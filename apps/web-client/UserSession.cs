using System.Security.Claims;
using System.Security.Cryptography;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;

namespace B2cStarter.WebClient;

/// <summary>
/// Who's signed in to the web client. The BFF signs in through the identity host, with
/// the authorization code flow and PKCE, as a confidential client, and keeps the tokens
/// it gets in its session cookie, which only it can read: data protection encrypts and
/// signs it, and it's HttpOnly, so no script on the page can reach it. The SPA learns who's
/// signed in from <see cref="UserPath"/>, never from a token.
/// </summary>
internal static partial class UserSession
{
    public const string CookieName = "web_client_session";

    /// <summary>
    /// Where the SPA sends the browser to sign in, with the local URL to come back to in
    /// <c>returnUrl</c>.
    /// </summary>
    public const string SignInPath = "/bff/sign-in";

    /// <summary>
    /// Where the browser goes to sign out, with the session's ID in <c>sessionId</c>, as
    /// <see cref="UserPath"/> gives it.
    /// </summary>
    public const string SignOutPath = "/bff/sign-out";

    public const string UserPath = "/bff/user";

    /// <summary>
    /// Where the SPA sends a signed-in browser to change the user's email, at the identity
    /// host, with the local URL to come back to in <c>returnUrl</c>. Coming back, it says
    /// whether the email changed, in <see cref="EmailChangedParameter"/>.
    /// </summary>
    public const string ChangeEmailPath = "/bff/change-email";

    /// <summary>
    /// The parameter, set to <c>true</c>, that the return URL of a change of email gets
    /// when the email changed, rather than the change being cancelled.
    /// </summary>
    public const string EmailChangedParameter = "emailChanged";

    /// <summary>The SPA's account settings, where a change of email returns by default.</summary>
    public const string AccountPath = "/account";

    /// <summary>The SPA's page for a browser that has signed out.</summary>
    public const string SignedOutPath = "/signed-out";

    /// <summary>
    /// The SPA's page for a browser whose sign-in failed, which offers to sign in again.
    /// </summary>
    public const string SignInFailedPath = SignedOutPath + "?signInFailed=true";

    /// <summary>How long a session lasts without being used.</summary>
    public static readonly TimeSpan IdleTimeout = TimeSpan.FromDays(14);

    /// <summary>
    /// How old a session's cookie gets before a request renews it, so that each use
    /// extends the session, to within this, without reissuing the cookie on every request.
    /// </summary>
    public static readonly TimeSpan RenewalInterval = TimeSpan.FromHours(1);

    // The scopes the BFF asks for: who's signing in, their email, and a refresh token.
    private static readonly string[] Scopes =
    [
        OpenIdConnectScope.OpenId,
        OpenIdConnectScope.Email,
        OpenIdConnectScope.OfflineAccess,
    ];

    // A random value per session, which a request to sign out must name. Only a page from
    // this origin can read it, from `UserPath`, so another site can't sign anyone out.
    private const string SessionIdClaim = "session_id";
    private const string EmailClaim = "email";

    // Marks a sign-in that started again after a failure, so that it isn't retried twice.
    private const string RetriedItem = "retried";

    // Marks a sign-in that asks the identity host to change the email, holding the email
    // it changes from, so that the new session can tell whether it changed.
    private const string ChangeEmailItem = "changeEmailFrom";

    // The authorization request's parameter that asks for the change, which the identity
    // host's `OidcEndpoints` reads.
    private const string AccountActionParameter = "account_action";
    private const string ChangeEmailAction = "change_email";

    public static void AddUserSession(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedOptions<OidcOptions>(
            builder.Configuration.GetSection(OidcOptions.SectionName)
        );

        // `http://localhost` needs it unsecured, and only there.
        var securePolicy = builder.Environment.IsDevelopment()
            ? CookieSecurePolicy.SameAsRequest
            : CookieSecurePolicy.Always;

        builder
            .Services.AddAuthentication(options =>
            {
                options.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
                options.DefaultChallengeScheme = OpenIdConnectDefaults.AuthenticationScheme;
            })
            .AddCookie(options =>
            {
                options.Cookie.Name = CookieName;
                options.Cookie.HttpOnly = true;
                options.Cookie.SecurePolicy = securePolicy;

                // So that following a link to the web client from another site, such as
                // from an email, arrives signed in. A request from another site that
                // changes state still needs an antiforgery token.
                options.Cookie.SameSite = SameSiteMode.Lax;
                options.ExpireTimeSpan = IdleTimeout;
                options.SlidingExpiration = true;
                options.Events.OnValidatePrincipal = RenewOncePastTheInterval;
            })
            .AddOpenIdConnect(options =>
            {
                options.ResponseType = OpenIdConnectResponseType.Code;
                options.UsePkce = true;

                // The code comes back in the URL's query, the code flow's default, rather
                // than in a form posted from the identity host's origin, so that the
                // correlation and nonce cookies can be `SameSite=Lax`, rather than `None`.
                options.ResponseMode = OpenIdConnectResponseMode.Query;
                options.CorrelationCookie.SameSite = SameSiteMode.Lax;
                options.CorrelationCookie.SecurePolicy = securePolicy;
                options.NonceCookie.SameSite = SameSiteMode.Lax;
                options.NonceCookie.SecurePolicy = securePolicy;

                options.Scope.Clear();
                foreach (var scope in Scopes)
                {
                    options.Scope.Add(scope);
                }

                // The tokens go in the session's cookie, encrypted, so that the BFF can
                // call the API as the user, and name the ID token when it signs out.
                options.SaveTokens = true;

                // The ID token says who's signed in. The identity host has no user info
                // endpoint.
                options.GetClaimsFromUserInfoEndpoint = false;
                options.MapInboundClaims = false;
                options.TokenValidationParameters.NameClaimType = EmailClaim;

                options.SignedOutRedirectUri = SignedOutPath;
                options.Events.OnRedirectToIdentityProvider = AskForAnyAccountAction;
                options.Events.OnTicketReceived = StartSession;
                options.Events.OnRemoteFailure = RetryOnceAsync;
            });
        builder
            .Services.AddOptions<OpenIdConnectOptions>(OpenIdConnectDefaults.AuthenticationScheme)
            .Configure<IOptions<OidcOptions>>(
                (options, oidc) =>
                {
                    options.Authority = oidc.Value.Authority;
                    options.ClientId = oidc.Value.ClientId;
                    options.ClientSecret = oidc.Value.ClientSecret;
                }
            );
    }

    public static void MapUserSession(this WebApplication app)
    {
        app.MapGet(SignInPath, SignIn);
        app.MapGet(SignOutPath, SignOut);
        app.MapGet(ChangeEmailPath, ChangeEmail);
        app.MapGet(UserPath, GetUser);
    }

    /// <summary>
    /// Whether a URL stays on this host, as ASP.NET Core's <c>IsLocalUrl</c> decides, so
    /// that signing in can't send a browser to another site.
    /// </summary>
    private static bool IsLocalUrl(string url) =>
        url.StartsWith('/')
        && (url.Length == 1 || (url[1] != '/' && url[1] != '\\'))
        && !url.Any(char.IsControl);

    // A browser that's already signed in goes straight back.
    private static IResult SignIn(HttpContext context, string? returnUrl)
    {
        var redirectUri = returnUrl is not null && IsLocalUrl(returnUrl) ? returnUrl : "/";
        if (context.User.Identity?.IsAuthenticated == true)
        {
            return TypedResults.LocalRedirect(redirectUri);
        }

        return TypedResults.Challenge(
            new AuthenticationProperties { RedirectUri = redirectUri },
            [OpenIdConnectDefaults.AuthenticationScheme]
        );
    }

    // An authorization request, even when signed in, unlike `SignIn`, which the identity
    // host turns to its change-email page before it completes. Completing it replaces the
    // session, with tokens that carry the email the identity host has by then. A browser
    // that isn't signed in has no email to change, so it signs in.
    private static IResult ChangeEmail(HttpContext context, string? returnUrl)
    {
        var redirectUri = returnUrl is not null && IsLocalUrl(returnUrl) ? returnUrl : AccountPath;
        var email = context.User.FindFirstValue(EmailClaim);
        if (context.User.Identity?.IsAuthenticated != true || email is null)
        {
            return SignIn(context, redirectUri);
        }

        return TypedResults.Challenge(
            new AuthenticationProperties(
                new Dictionary<string, string?> { [ChangeEmailItem] = email }
            )
            {
                RedirectUri = redirectUri,
            },
            [OpenIdConnectDefaults.AuthenticationScheme]
        );
    }

    // Ends the BFF's session, then sends the browser to the identity host to end its own,
    // which sends it back here, and on to `SignedOutPath`.
    private static Results<SignOutHttpResult, RedirectHttpResult, ProblemHttpResult> SignOut(
        HttpContext context,
        string? sessionId,
        ILoggerFactory loggers
    )
    {
        if (context.User.Identity?.IsAuthenticated != true)
        {
            return TypedResults.LocalRedirect(SignedOutPath);
        }

        if (sessionId is null || sessionId != context.User.FindFirstValue(SessionIdClaim))
        {
            LogSignOutRefused(loggers.CreateLogger(nameof(UserSession)));
            return TypedResults.Problem(
                statusCode: StatusCodes.Status400BadRequest,
                title: "The request to sign out doesn't name the session."
            );
        }

        return TypedResults.SignOut(
            new AuthenticationProperties { RedirectUri = SignedOutPath },
            [
                CookieAuthenticationDefaults.AuthenticationScheme,
                OpenIdConnectDefaults.AuthenticationScheme,
            ]
        );
    }

    private static Results<Ok<User>, ProblemHttpResult> GetUser(HttpContext context)
    {
        if (context.User.Identity?.IsAuthenticated != true)
        {
            return TypedResults.Problem(
                statusCode: StatusCodes.Status401Unauthorized,
                title: "No one is signed in."
            );
        }

        var sessionId = context.User.FindFirstValue(SessionIdClaim) ?? "";
        return TypedResults.Ok(
            new User(
                context.User.FindFirstValue(EmailClaim) ?? "",
                SignOutPath + QueryString.Create("sessionId", sessionId)
            )
        );
    }

    private static Task AskForAnyAccountAction(RedirectContext context)
    {
        if (context.Properties.Items.ContainsKey(ChangeEmailItem))
        {
            context.ProtocolMessage.SetParameter(AccountActionParameter, ChangeEmailAction);
        }

        return Task.CompletedTask;
    }

    // The cookie lasts until the browser's closed unless it's persistent. A change of
    // email that was cancelled comes back with the same email, and says nothing.
    private static Task StartSession(TicketReceivedContext context)
    {
        context.Properties!.IsPersistent = true;
        var identity = (ClaimsIdentity)context.Principal!.Identity!;
        identity.AddClaim(
            new Claim(SessionIdClaim, Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(16)))
        );

        if (
            context.Properties.Items.TryGetValue(ChangeEmailItem, out var previousEmail)
            && identity.FindFirst(EmailClaim)?.Value != previousEmail
            && context.ReturnUri is not null
        )
        {
            context.ReturnUri = QueryHelpers.AddQueryString(
                context.ReturnUri,
                EmailChangedParameter,
                "true"
            );
        }

        return Task.CompletedTask;
    }

    private static Task RenewOncePastTheInterval(CookieValidatePrincipalContext context)
    {
        var issued = context.Properties.IssuedUtc;
        // Authentication sets it from the host's `TimeProvider`.
        var now = context.Options.TimeProvider!.GetUtcNow();
        if (issued is not null && now - issued >= RenewalInterval)
        {
            context.ShouldRenew = true;
        }

        return Task.CompletedTask;
    }

    // A sign-in link opened in another browser signs that browser in to the identity host,
    // which then returns it here without the cookies that the sign-in started with, so the
    // callback fails. Starting again completes at once, since the identity host has now
    // signed the browser in. A failure of a sign-in that already started again goes to the
    // SPA, which offers to sign in, rather than around again.
    private static async Task RetryOnceAsync(RemoteFailureContext context)
    {
        var logger = context
            .HttpContext.RequestServices.GetRequiredService<ILoggerFactory>()
            .CreateLogger(nameof(UserSession));
        var properties = context.Properties;
        var returnUrl = properties?.RedirectUri is { } uri && IsLocalUrl(uri) ? uri : "/";

        if (properties?.Items.ContainsKey(RetriedItem) == true)
        {
            LogSignInFailed(logger, context.Failure);
            context.Response.Redirect(SignInFailedPath);
        }
        else
        {
            LogSignInRetried(logger, context.Failure?.Message);
            var items = new Dictionary<string, string?> { [RetriedItem] = "" };

            // So that a change of email that started again still asks for the change.
            if (properties?.Items.TryGetValue(ChangeEmailItem, out var previousEmail) == true)
            {
                items[ChangeEmailItem] = previousEmail;
            }

            await context.HttpContext.ChallengeAsync(
                OpenIdConnectDefaults.AuthenticationScheme,
                new AuthenticationProperties(items) { RedirectUri = returnUrl }
            );
        }

        context.HandleResponse();
    }

    [LoggerMessage(
        EventId = 2001,
        Level = LogLevel.Warning,
        Message = "Refused to sign out, since the request didn't name the session."
    )]
    private static partial void LogSignOutRefused(ILogger logger);

    [LoggerMessage(
        EventId = 2002,
        Level = LogLevel.Information,
        Message = "Started a sign-in again, since its callback failed: {Reason}"
    )]
    private static partial void LogSignInRetried(ILogger logger, string? reason);

    [LoggerMessage(
        EventId = 2003,
        Level = LogLevel.Warning,
        Message = "A sign-in failed again after starting again."
    )]
    private static partial void LogSignInFailed(ILogger logger, Exception? exception);

    /// <param name="Email">The signed-in user's proven email.</param>
    /// <param name="SignOutUrl">Where to send the browser to sign out.</param>
    private sealed record User(string Email, string SignOutUrl);
}
