using B2cStarter.Identity.SignIn;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;

namespace B2cStarter.Identity.ChangeEmail;

/// <summary>
/// What the change-email page calls to change the signed-in identity's email: reading
/// the current one, asking for an email with a code at the new one, then bringing the
/// code back. Each needs the identity host's own sign-in, with Identity's cookie.
/// </summary>
/// <remarks>
/// A client asks for the change in an authorization request, which
/// <c>OidcEndpoints</c> turns to this page before it completes. Each POST takes a JSON
/// body, and the browser binding cookie is <c>SameSite=Strict</c>, as signing in's are,
/// so that another site can't make a browser call one (see <c>EmailSignInEndpoints</c>).
/// </remarks>
internal static partial class EmailChangeEndpoints
{
    /// <summary>The change-email UI's page, which the sign-in UI serves.</summary>
    public const string PagePath = "/change-email";

    public const string CurrentEmailPath = "/api/email-change/current";
    public const string RequestPath = "/api/email-change/email";
    public const string CodePath = "/api/email-change/code";

    /// <summary>
    /// Holds the random value that binds a code to the browser that asked for it.
    /// </summary>
    public const string BrowserBindingCookie = "email_change_browser";

    /// <summary>
    /// The <c>code</c> of each problem that the change-email UI branches on, besides
    /// those it shares with signing in, such as <c>wrongCode</c>.
    /// </summary>
    public static class Codes
    {
        public const string SignedOut = "signedOut";
        public const string CurrentEmail = "currentEmail";
        public const string TooManyEmails = "tooManyEmailChangeEmails";
        public const string Expired = "emailChangeExpired";
        public const string Taken = "emailTaken";
    }

    private const string CookiePath = "/api/email-change";

    // Its own, so that changing an email and signing in don't count towards each
    // other's limit, which is the same.
    private const string PerIpPolicy = "email-change-per-ip";

    /// <remarks>After <c>AddEmailSignIn</c>, whose options, email, and rate limiter it uses.</remarks>
    public static WebApplicationBuilder AddEmailChange(this WebApplicationBuilder builder)
    {
        builder.Services.AddScoped<EmailChange>();
        builder.Services.Configure<RateLimiterOptions>(limiter =>
            limiter.AddPolicy(PerIpPolicy, EmailSignInEndpoints.PerIpPartition)
        );

        return builder;
    }

    public static WebApplication MapEmailChange(this WebApplication app)
    {
        app.MapGet(CurrentEmailPath, CurrentEmailAsync);
        app.MapPost(RequestPath, RequestEmailAsync).RequireRateLimiting(PerIpPolicy);
        app.MapPost(CodePath, RedeemCodeAsync);

        return app;
    }

    private static async Task<Results<Ok<CurrentEmail>, ProblemHttpResult>> CurrentEmailAsync(
        HttpContext context,
        UserManager<IdentityUser<Guid>> identities
    )
    {
        var identity = await SignedInIdentityAsync(context, identities);

        return identity is null
            ? SignedOutProblem()
            : TypedResults.Ok(new CurrentEmail(identity.Email!));
    }

    private static async Task<
        Results<NoContent, ValidationProblem, ProblemHttpResult>
    > RequestEmailAsync(
        EmailRequest request,
        EmailChange change,
        UserManager<IdentityUser<Guid>> identities,
        HttpContext context,
        ILoggerFactory loggers,
        CancellationToken cancellationToken
    )
    {
        var identity = await SignedInIdentityAsync(context, identities);
        if (identity is null)
        {
            return SignedOutProblem();
        }

        if (!EmailAddress.TryParse(request.Email, out var email))
        {
            return TypedResults.ValidationProblem(
                new Dictionary<string, string[]>
                {
                    ["email"] = ["Enter an email address, such as you@example.com."],
                }
            );
        }

        var returnUrl = request.ReturnUrl;
        if (returnUrl is not null && !EmailSignInEndpoints.IsLocalUrl(returnUrl))
        {
            LogNonLocalReturnUrl(loggers.CreateLogger(typeof(EmailChangeEndpoints)));
            returnUrl = null;
        }

        switch (await change.RequestAsync(identity, email, returnUrl, cancellationToken))
        {
            case EmailChangeRequestResult.Sent sent:
                context.Response.Cookies.Append(
                    BrowserBindingCookie,
                    sent.BrowserBinding,
                    BrowserBindingOptions(context)
                );
                return TypedResults.NoContent();

            case EmailChangeRequestResult.CurrentEmail:
                return EmailSignInEndpoints.Problem(
                    StatusCodes.Status400BadRequest,
                    Codes.CurrentEmail,
                    "That's your email already. Enter a different one."
                );

            case EmailChangeRequestResult.TooManyEmails tooMany:
                EmailSignInEndpoints.SetRetryAfter(context.Response, tooMany.RetryAfter);
                return EmailSignInEndpoints.Problem(
                    StatusCodes.Status429TooManyRequests,
                    Codes.TooManyEmails,
                    "This address has been sent too many emails to change to it. Try again later."
                );

            case EmailChangeRequestResult.NotSent notSent:
                return TypedResults.Problem(notSent.Problem);

            default:
                throw new InvalidOperationException(
                    "An email change request ended in a way it can't."
                );
        }
    }

    private static async Task<
        Results<Ok<Changed>, ValidationProblem, ProblemHttpResult>
    > RedeemCodeAsync(
        CodeRequest request,
        EmailChange change,
        UserManager<IdentityUser<Guid>> identities,
        SignInManager<IdentityUser<Guid>> signIns,
        HttpContext context,
        CancellationToken cancellationToken
    )
    {
        var identity = await SignedInIdentityAsync(context, identities);
        if (identity is null)
        {
            return SignedOutProblem();
        }

        if (!SignInSecrets.TryParseCode(request.Code, out var code))
        {
            return TypedResults.ValidationProblem(
                new Dictionary<string, string[]>
                {
                    ["code"] = [$"Enter the {SignInSecrets.CodeLength}-digit code from the email."],
                }
            );
        }

        // Missing in a browser that didn't ask for this code, and once its lifetime is up.
        if (
            !context.Request.Cookies.TryGetValue(BrowserBindingCookie, out var browserBinding)
            || string.IsNullOrEmpty(browserBinding)
        )
        {
            return ExpiredProblem();
        }

        switch (await change.RedeemCodeAsync(identity, browserBinding, code, cancellationToken))
        {
            case EmailChangeProofResult.Changed changed:
                // The change renewed the identity's security stamp, which this browser's
                // cookie must carry, or its next validation would sign it out.
                await signIns.RefreshSignInAsync(changed.Identity);
                DeleteBrowserBinding(context);
                return TypedResults.Ok(
                    new Changed(changed.ReturnUrl ?? EmailSignInEndpoints.SignedInPath)
                );

            case EmailChangeProofResult.Taken:
                DeleteBrowserBinding(context);
                return EmailSignInEndpoints.Problem(
                    StatusCodes.Status409Conflict,
                    Codes.Taken,
                    "Another account has that email, so yours is unchanged. Enter a different one."
                );

            case EmailChangeProofResult.WrongCode wrongCode:
                return EmailSignInEndpoints.Problem(
                    StatusCodes.Status400BadRequest,
                    EmailSignInEndpoints.Codes.WrongCode,
                    "That code isn't right. Check the email, and try again.",
                    new Dictionary<string, object?> { ["attemptsLeft"] = wrongCode.AttemptsLeft }
                );

            case EmailChangeProofResult.TooManyWrongCodes:
                return EmailSignInEndpoints.Problem(
                    StatusCodes.Status400BadRequest,
                    EmailSignInEndpoints.Codes.TooManyWrongCodes,
                    "Too many wrong codes were entered. Ask for a new email."
                );

            case EmailChangeProofResult.Expired:
                return ExpiredProblem();

            default:
                throw new InvalidOperationException(
                    "An email change proof ended in a way it can't."
                );
        }
    }

    // The identity signed in to the identity host, which, unlike the OIDC endpoints, these
    // don't send to sign in, since the page can't follow a redirect from a script.
    private static async Task<IdentityUser<Guid>?> SignedInIdentityAsync(
        HttpContext context,
        UserManager<IdentityUser<Guid>> identities
    )
    {
        var signedIn = await context.AuthenticateAsync(IdentityConstants.ApplicationScheme);

        return signedIn.Succeeded ? await identities.GetUserAsync(signedIn.Principal) : null;
    }

    private static ProblemHttpResult SignedOutProblem() =>
        EmailSignInEndpoints.Problem(
            StatusCodes.Status401Unauthorized,
            Codes.SignedOut,
            "Sign in again to change your email."
        );

    private static ProblemHttpResult ExpiredProblem() =>
        EmailSignInEndpoints.Problem(
            StatusCodes.Status400BadRequest,
            Codes.Expired,
            "This code has expired, been used, or been replaced by a newer email. Ask for a new email."
        );

    private static void DeleteBrowserBinding(HttpContext context) =>
        context.Response.Cookies.Delete(BrowserBindingCookie, BrowserBindingOptions(context));

    // Sent only to these endpoints, and only from this site, and lasting only as long as
    // the code does. `http://localhost` needs it unsecured, and only there.
    private static CookieOptions BrowserBindingOptions(HttpContext context) =>
        new()
        {
            HttpOnly = true,
            IsEssential = true,
            MaxAge = PendingSignInRules.Lifetime,
            Path = CookiePath,
            SameSite = SameSiteMode.Strict,
            Secure =
                context.Request.IsHttps
                || !context.RequestServices.GetRequiredService<IHostEnvironment>().IsDevelopment(),
        };

    [LoggerMessage(
        EventId = 2301,
        Level = LogLevel.Warning,
        Message = "Ignored an email change request's return URL, which isn't local."
    )]
    private static partial void LogNonLocalReturnUrl(ILogger logger);

    private sealed record CurrentEmail(string Email);

    /// <param name="ReturnUrl">A local URL, such as a client's authorization request.</param>
    private sealed record EmailRequest(string? Email, string? ReturnUrl);

    private sealed record CodeRequest(string? Code);

    /// <param name="ReturnUrl">Where to send the browser next.</param>
    private sealed record Changed(string ReturnUrl);
}
