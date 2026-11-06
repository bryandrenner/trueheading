using System.Security.Claims;
using Microsoft.AspNetCore;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using OpenIddict.Abstractions;
using OpenIddict.Server.AspNetCore;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace B2cStarter.Identity;

/// <summary>
/// The authorization and token endpoints' own handlers, which OpenIddict calls once it
/// has validated a request, so that they decide who's signed in, and what their tokens
/// say. OpenIddict serves discovery and the signing keys itself.
/// </summary>
internal static partial class OidcEndpoints
{
    private static readonly string[] OidcPathPrefixes = ["/connect", "/.well-known"];

    public static WebApplication MapOidcEndpoints(this WebApplication app)
    {
        app.MapMethods(
            OidcServer.AuthorizationPath,
            [HttpMethods.Get, HttpMethods.Post],
            AuthorizeAsync
        );
        app.MapPost(OidcServer.TokenPath, ExchangeAsync);

        // So that a path under the OIDC endpoints' prefixes that none of them serves gets
        // a 404, rather than the sign-in UI, which every other path goes to. OpenIddict
        // answers discovery and the signing keys before routing, and the endpoints above
        // are more specific than these.
        foreach (var prefix in OidcPathPrefixes)
        {
            app.Map($"{prefix}/{{**path}}", () => TypedResults.NotFound());
        }

        return app;
    }

    // Every client is first-party, so a signed-in identity is never asked to consent.
    private static async Task<IResult> AuthorizeAsync(
        HttpContext context,
        UserManager<IdentityUser<Guid>> identities
    )
    {
        var request = OpenIddictRequest(context);

        var signedIn = await context.AuthenticateAsync(IdentityConstants.ApplicationScheme);
        var identity = signedIn.Succeeded
            ? await identities.GetUserAsync(signedIn.Principal)
            : null;
        if (identity is null)
        {
            // Back to this same request once signed in, whether it came as a query or
            // a form.
            var parameters = context.Request.HasFormContentType
                ? context.Request.Form.ToList()
                : context.Request.Query.ToList();
            return Results.Challenge(
                new AuthenticationProperties
                {
                    RedirectUri =
                        context.Request.PathBase
                        + context.Request.Path
                        + QueryString.Create(parameters),
                },
                [IdentityConstants.ApplicationScheme]
            );
        }

        return SignIn(identity, request.GetScopes());
    }

    // OpenIddict has already checked the code or refresh token, the client, and the
    // PKCE verifier. This checks that the identity still exists, and refreshes what its
    // tokens say.
    private static async Task<IResult> ExchangeAsync(
        HttpContext context,
        UserManager<IdentityUser<Guid>> identities,
        ILoggerFactory loggers
    )
    {
        var request = OpenIddictRequest(context);
        if (!request.IsAuthorizationCodeGrantType() && !request.IsRefreshTokenGrantType())
        {
            // OpenIddict rejects any other grant before it reaches this.
            throw new InvalidOperationException(
                $"The grant type {request.GrantType} isn't supported."
            );
        }

        var granted = await context.AuthenticateAsync(
            OpenIddictServerAspNetCoreDefaults.AuthenticationScheme
        );
        var subject = granted.Principal?.GetClaim(Claims.Subject);
        var identity = subject is null ? null : await identities.FindByIdAsync(subject);
        if (identity is null)
        {
            LogIdentityGone(loggers.CreateLogger(typeof(OidcEndpoints)), subject);
            return Results.Forbid(
                new AuthenticationProperties(
                    new Dictionary<string, string?>
                    {
                        [OpenIddictServerAspNetCoreConstants.Properties.Error] =
                            Errors.InvalidGrant,
                        [OpenIddictServerAspNetCoreConstants.Properties.ErrorDescription] =
                            "The identity no longer exists.",
                    }
                ),
                [OpenIddictServerAspNetCoreDefaults.AuthenticationScheme]
            );
        }

        return SignIn(identity, granted.Principal!.GetScopes());
    }

    private static OpenIddictRequest OpenIddictRequest(HttpContext context) =>
        context.GetOpenIddictServerRequest()
        ?? throw new InvalidOperationException("OpenIddict didn't pass on an OIDC request.");

    // The `sub` is the identity's ID, which the product's users refer to it by. The
    // email goes only to a client granted the `email` scope.
    private static IResult SignIn(IdentityUser<Guid> identity, IEnumerable<string> scopes)
    {
        var claims = new ClaimsIdentity(
            OpenIddictServerAspNetCoreDefaults.AuthenticationScheme,
            Claims.Name,
            Claims.Role
        );
        claims.SetClaim(Claims.Subject, identity.Id.ToString());

        var granted = scopes.ToList();
        if (granted.Contains(Scopes.Email))
        {
            claims.SetClaim(Claims.Email, identity.Email);
            claims.SetClaim(Claims.EmailVerified, identity.EmailConfirmed);
        }

        claims.SetScopes(granted);
        claims.SetDestinations(_ => [Destinations.AccessToken, Destinations.IdentityToken]);

        return Results.SignIn(
            new ClaimsPrincipal(claims),
            properties: null,
            OpenIddictServerAspNetCoreDefaults.AuthenticationScheme
        );
    }

    [LoggerMessage(
        EventId = 1,
        Level = LogLevel.Warning,
        Message = "Refused tokens for the identity {Subject}, which no longer exists."
    )]
    private static partial void LogIdentityGone(ILogger logger, string? subject);
}
