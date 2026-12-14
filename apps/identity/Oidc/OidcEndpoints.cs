using System.Security.Claims;
using Microsoft.AspNetCore;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Primitives;
using OpenIddict.Abstractions;
using OpenIddict.Server.AspNetCore;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace B2cStarter.Identity.Oidc;

/// <summary>
/// The authorization, token, and end-session endpoints' own handlers, which OpenIddict
/// calls once it has validated a request, so that they decide who's signed in, what their
/// tokens say, and when to sign out. OpenIddict serves discovery and the signing keys
/// itself.
/// </summary>
internal static partial class OidcEndpoints
{
    /// <summary>
    /// An authorization request's parameter that asks for an action on the signed-in
    /// identity's account before it completes, as Keycloak's application-initiated
    /// actions do.
    /// </summary>
    public const string AccountActionParameter = "account_action";

    /// <summary>Asks to change the identity's email, at the change-email page.</summary>
    public const string ChangeEmailAction = "change_email";

    private static readonly string[] OidcPathPrefixes = ["/connect", "/.well-known"];

    public static WebApplication MapOidcEndpoints(this WebApplication app)
    {
        app.MapMethods(
            OidcServer.AuthorizationPath,
            [HttpMethods.Get, HttpMethods.Post],
            AuthorizeAsync
        );
        app.MapPost(OidcServer.TokenPath, ExchangeAsync);
        app.MapMethods(
            OidcServer.EndSessionPath,
            [HttpMethods.Get, HttpMethods.Post],
            EndSessionAsync
        );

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

        // Back to this same request once signed in, or once its action is done, whether
        // it came as a query or a form.
        var parameters = context.Request.HasFormContentType
            ? context.Request.Form.ToList()
            : context.Request.Query.ToList();

        var signedIn = await context.AuthenticateAsync(IdentityConstants.ApplicationScheme);
        var identity = signedIn.Succeeded
            ? await identities.GetUserAsync(signedIn.Principal)
            : null;
        if (identity is null)
        {
            // Keeping the action, so that its page follows signing in.
            return TypedResults.Challenge(
                new AuthenticationProperties { RedirectUri = RequestUrl(context, parameters) },
                [IdentityConstants.ApplicationScheme]
            );
        }

        // Without the action, so that its page sends the browser back to complete the
        // request, whether it did the action or was cancelled, rather than to itself.
        if (parameters.Any(IsChangeEmailAction))
        {
            var withoutAction = parameters.Where(parameter => !IsChangeEmailAction(parameter));
            return TypedResults.Redirect(
                IdentityUiPaths.ChangeEmail
                    + QueryString.Create("ReturnUrl", RequestUrl(context, withoutAction))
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
            return TypedResults.Forbid(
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

    // A client, such as the web client's BFF, sends the browser here once it has signed
    // out itself. The browser is signed out of the identity host too only when the request
    // names, in `id_token_hint`, an ID token that this host issued to the identity that's
    // signed in. Otherwise another site could sign a visitor out by linking here, even
    // with an ID token of its own. Either way, OpenIddict then sends the browser back to
    // the client's `post_logout_redirect_uri`, if the client registered it, or to the
    // sign-in page.
    private static async Task<SignOutHttpResult> EndSessionAsync(
        HttpContext context,
        UserManager<IdentityUser<Guid>> identities,
        ILoggerFactory loggers
    )
    {
        var hint = await context.AuthenticateAsync(
            OpenIddictServerAspNetCoreDefaults.AuthenticationScheme
        );
        var hintedSubject = hint.Principal?.GetClaim(Claims.Subject);

        var signedIn = await context.AuthenticateAsync(IdentityConstants.ApplicationScheme);
        var signedInSubject = signedIn.Succeeded ? identities.GetUserId(signedIn.Principal) : null;

        if (signedInSubject is not null && signedInSubject == hintedSubject)
        {
            await context.SignOutAsync(IdentityConstants.ApplicationScheme);
        }
        else if (signedInSubject is not null)
        {
            LogSignOutWithoutHint(loggers.CreateLogger(typeof(OidcEndpoints)));
        }

        return TypedResults.SignOut(
            new AuthenticationProperties { RedirectUri = IdentityUiPaths.SignIn },
            [OpenIddictServerAspNetCoreDefaults.AuthenticationScheme]
        );
    }

    private static string RequestUrl(
        HttpContext context,
        IEnumerable<KeyValuePair<string, StringValues>> parameters
    ) => context.Request.PathBase + context.Request.Path + QueryString.Create(parameters);

    private static bool IsChangeEmailAction(KeyValuePair<string, StringValues> parameter) =>
        parameter.Key == AccountActionParameter && parameter.Value == ChangeEmailAction;

    private static OpenIddictRequest OpenIddictRequest(HttpContext context) =>
        context.GetOpenIddictServerRequest()
        ?? throw new InvalidOperationException("OpenIddict didn't pass on an OIDC request.");

    // The `sub` is the identity's ID, which the product's users refer to it by. The
    // email goes only to a client granted the `email` scope. Every client is first-party,
    // and calls the API, so every access token is for it.
    private static SignInHttpResult SignIn(IdentityUser<Guid> identity, IEnumerable<string> scopes)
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
        claims.SetAudiences(OidcServer.ApiAudience);
        claims.SetDestinations(_ => [Destinations.AccessToken, Destinations.IdentityToken]);

        return TypedResults.SignIn(
            new ClaimsPrincipal(claims),
            properties: null,
            OpenIddictServerAspNetCoreDefaults.AuthenticationScheme
        );
    }

    [LoggerMessage(
        EventId = 2501,
        Level = LogLevel.Warning,
        Message = "Refused tokens for the identity {Subject}, which no longer exists."
    )]
    private static partial void LogIdentityGone(ILogger logger, string? subject);

    [LoggerMessage(
        EventId = 2502,
        Level = LogLevel.Warning,
        Message = "Kept the browser signed in, since its request to sign out named no ID token of its identity."
    )]
    private static partial void LogSignOutWithoutHint(ILogger logger);
}
