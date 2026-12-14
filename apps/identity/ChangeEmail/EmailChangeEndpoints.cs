using System.Text.Json.Serialization;
using B2cStarter.Identity.EmailProofs;
using B2cStarter.Identity.SignIn;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;

namespace B2cStarter.Identity.ChangeEmail;

/// <summary>
/// What the change-email pages call to change the signed-in identity's email: reading
/// the current one, asking for an email with a link and a code at the new one, then
/// bringing either back, and checking what's become of the change. Reading, asking, and
/// the code need the identity host's own sign-in, with Identity's cookie. The link works
/// in any browser, and the status in the browser that asked, by their secrets.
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

    public const string CurrentEmailPath = GroupPath + CurrentEmailRoute;
    public const string RequestPath = GroupPath + RequestRoute;
    public const string CodePath = GroupPath + CodeRoute;
    public const string LinkPath = GroupPath + LinkRoute;
    public const string LinkEmailPath = GroupPath + LinkEmailRoute;
    public const string StatusPath = GroupPath + StatusRoute;

    /// <summary>
    /// Holds the random value that binds a code, and the change's status, to the browser
    /// that asked for it. It's kept for its lifetime, even once the email changes, so that
    /// each of the browser's tabs can learn what became of the change.
    /// </summary>
    public const string BrowserBindingCookie = "email_change_browser";

    /// <summary>
    /// The <c>code</c> of each problem that the change-email UI branches on, besides
    /// those that every email proof shares, such as <c>wrongCode</c>.
    /// </summary>
    public static class Codes
    {
        public const string SignedOut = "signedOut";
        public const string CurrentEmail = "currentEmail";
        public const string TooManyEmails = "tooManyEmailChangeEmails";
        public const string Expired = "emailChangeExpired";
        public const string Taken = "emailTaken";
    }

    private const string GroupRoute = "/email-change";
    private const string GroupPath = IdentityApi.Path + GroupRoute;
    private const string CurrentEmailRoute = "/current";
    private const string RequestRoute = "/email";
    private const string CodeRoute = "/code";
    private const string LinkRoute = "/link";
    private const string LinkEmailRoute = "/link/email";
    private const string StatusRoute = "/status";

    // Its own, so that changing an email and signing in don't count towards each
    // other's limit, which is the same.
    private const string PerIpPolicy = "email-change-per-ip";

    /// <remarks>After <c>AddEmailProofs</c>, whose options, email, and rate limiter it uses.</remarks>
    public static WebApplicationBuilder AddEmailChange(this WebApplicationBuilder builder)
    {
        builder.Services.AddScoped<EmailChange>();
        builder.Services.Configure<RateLimiterOptions>(limiter =>
            limiter.AddPolicy(PerIpPolicy, EmailProofLimits.PerIpPartition)
        );

        return builder;
    }

    public static IEndpointRouteBuilder MapEmailChange(this IEndpointRouteBuilder api)
    {
        var change = api.MapGroup(GroupRoute);
        change.MapGet(CurrentEmailRoute, CurrentEmailAsync);
        change.MapPost(RequestRoute, RequestEmailAsync).RequireRateLimiting(PerIpPolicy);
        change.MapPost(CodeRoute, RedeemCodeAsync);
        change.MapPost(LinkRoute, RedeemLinkAsync);
        change.MapPost(StatusRoute, CheckStatusAsync);

        // A POST, though it changes nothing, so that the token travels in a body, rather
        // than in a URL that logs and traces would record.
        change.MapPost(LinkEmailRoute, NewEmailForLinkAsync);

        return api;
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
            return EmailProofProblems.InvalidEmail();
        }

        // So that changing an email can't send a browser to another site.
        var returnUrl = request.ReturnUrl;
        if (returnUrl is not null && !RedirectHttpResult.IsLocalUrl(returnUrl))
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
                return EmailProofProblems.Coded(
                    StatusCodes.Status400BadRequest,
                    Codes.CurrentEmail,
                    "That's your email already. Enter a different one."
                );

            case EmailChangeRequestResult.TooManyEmails tooMany:
                EmailProofLimits.SetRetryAfter(context.Response, tooMany.RetryAfter);
                return EmailProofProblems.Coded(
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

        if (!EmailProofSecrets.TryParseCode(request.Code, out var code))
        {
            return EmailProofProblems.InvalidCode();
        }

        var browserBinding = BrowserBinding(context);
        if (browserBinding is null)
        {
            return ExpiredProblem();
        }

        switch (await change.RedeemCodeAsync(identity, browserBinding, code, cancellationToken))
        {
            case EmailChangeProofResult.Changed changed:
                await KeepSignedInAsync(signIns, changed.Identity);
                return TypedResults.Ok(new Changed(ReturnUrlOrSignedInPage(changed.ReturnUrl)));

            case EmailChangeProofResult.Taken:
                return TakenProblem();

            case EmailChangeProofResult.WrongCode wrongCode:
                return EmailProofProblems.WrongCode(wrongCode.AttemptsLeft);

            case EmailChangeProofResult.TooManyWrongCodes:
                return EmailProofProblems.TooManyWrongCodes();

            case EmailChangeProofResult.Expired:
                return ExpiredProblem();

            default:
                throw new InvalidOperationException(
                    "An email change proof ended in a way it can't."
                );
        }
    }

    private static async Task<
        Results<Ok<LinkRedeemed>, ValidationProblem, ProblemHttpResult>
    > RedeemLinkAsync(
        LinkRequest request,
        EmailChange change,
        UserManager<IdentityUser<Guid>> identities,
        SignInManager<IdentityUser<Guid>> signIns,
        HttpContext context,
        CancellationToken cancellationToken
    )
    {
        if (string.IsNullOrEmpty(request.Token))
        {
            return EmailProofProblems.MissingToken();
        }

        var signedIn = await SignedInIdentityAsync(context, identities);
        switch (
            await change.RedeemLinkAsync(
                request.Token,
                BrowserBinding(context),
                signedIn,
                cancellationToken
            )
        )
        {
            case EmailChangeProofResult.Changed changed:
                if (signedIn?.Id == changed.Identity.Id)
                {
                    await KeepSignedInAsync(signIns, changed.Identity);
                }

                return TypedResults.Ok(
                    new LinkRedeemed(
                        changed.Identity.Email!,
                        changed.ContinuesHere ? ReturnUrlOrSignedInPage(changed.ReturnUrl) : null
                    )
                );

            case EmailChangeProofResult.Taken:
                return TakenProblem();

            case EmailChangeProofResult.Expired:
                return ExpiredProblem();

            default:
                throw new InvalidOperationException(
                    "An email change link ended in a way it can't."
                );
        }
    }

    private static async Task<
        Results<Ok<LinkEmail>, ValidationProblem, ProblemHttpResult>
    > NewEmailForLinkAsync(
        LinkRequest request,
        EmailChange change,
        CancellationToken cancellationToken
    )
    {
        if (string.IsNullOrEmpty(request.Token))
        {
            return EmailProofProblems.MissingToken();
        }

        var email = await change.NewEmailForLinkAsync(request.Token, cancellationToken);

        return email is null ? ExpiredProblem() : TypedResults.Ok(new LinkEmail(email));
    }

    // Takes an empty JSON body, so that another site can't make a browser call it, since
    // going on to the client's request is decided here.
    private static async Task<Results<Ok<Status>, ProblemHttpResult>> CheckStatusAsync(
        StatusRequest request,
        EmailChange change,
        UserManager<IdentityUser<Guid>> identities,
        SignInManager<IdentityUser<Guid>> signIns,
        HttpContext context,
        CancellationToken cancellationToken
    )
    {
        var browserBinding = BrowserBinding(context);
        if (browserBinding is null)
        {
            return ExpiredProblem();
        }

        var signedIn = await SignedInIdentityAsync(context, identities);
        switch (await change.CheckAsync(browserBinding, signedIn, cancellationToken))
        {
            case EmailChangeStatus.Pending:
                return TypedResults.Ok(new Status(Status.Pending));

            case EmailChangeStatus.Changed changed:
                if (signedIn is not null)
                {
                    await KeepSignedInAsync(signIns, changed.Identity);
                }

                return TypedResults.Ok(
                    new Status(
                        Status.Changed,
                        ReturnUrl: ReturnUrlOrSignedInPage(changed.ReturnUrl)
                    )
                );

            case EmailChangeStatus.ContinuedElsewhere continued:
                return TypedResults.Ok(
                    new Status(Status.ContinuedElsewhere, Email: continued.Email)
                );

            case EmailChangeStatus.Taken:
                return TakenProblem();

            case EmailChangeStatus.Expired:
                return ExpiredProblem();

            default:
                throw new InvalidOperationException("An email change's status is one it can't be.");
        }
    }

    // Missing in a browser that didn't ask for the change, and once its lifetime is up.
    private static string? BrowserBinding(HttpContext context) =>
        context.Request.Cookies.TryGetValue(BrowserBindingCookie, out var browserBinding)
        && !string.IsNullOrEmpty(browserBinding)
            ? browserBinding
            : null;

    // The change renewed the identity's security stamp, which this browser's cookie must
    // carry, or its next validation would sign it out.
    private static Task KeepSignedInAsync(
        SignInManager<IdentityUser<Guid>> signIns,
        IdentityUser<Guid> identity
    ) => signIns.RefreshSignInAsync(identity);

    private static string ReturnUrlOrSignedInPage(string? returnUrl) =>
        returnUrl ?? EmailSignInEndpoints.SignedInPath;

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
        EmailProofProblems.Coded(
            StatusCodes.Status401Unauthorized,
            Codes.SignedOut,
            "Sign in again to change your email."
        );

    private static ProblemHttpResult ExpiredProblem() =>
        EmailProofProblems.Coded(
            StatusCodes.Status400BadRequest,
            Codes.Expired,
            "This link or code has expired, been used, or been replaced by a newer email. Ask for a new email."
        );

    private static ProblemHttpResult TakenProblem() =>
        EmailProofProblems.Coded(
            StatusCodes.Status409Conflict,
            Codes.Taken,
            "Another account has that email, so yours is unchanged. Enter a different one."
        );

    // Sent only to these endpoints, and only from this site, and lasting only as long as
    // the code does. `http://localhost` needs it unsecured, and only there.
    private static CookieOptions BrowserBindingOptions(HttpContext context) =>
        new()
        {
            HttpOnly = true,
            IsEssential = true,
            MaxAge = EmailProofRules.Lifetime,
            Path = GroupPath,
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

    private sealed record LinkRequest(string? Token);

    private sealed record LinkEmail(string Email);

    /// <param name="Email">The identity's new email.</param>
    /// <param name="ReturnUrl">
    /// Where to send the browser next, or null when the browser that asked goes on.
    /// </param>
    private sealed record LinkRedeemed(string Email, string? ReturnUrl);

    // Empty: the browser binding cookie says which change.
    private sealed record StatusRequest;

    /// <param name="Value">One of the constants, which the change-email page branches on.</param>
    /// <param name="ReturnUrl">Where to send the browser next, once it's <see cref="Changed"/>.</param>
    /// <param name="Email">The new email, once it's <see cref="ContinuedElsewhere"/>.</param>
    private sealed record Status(
        [property: JsonPropertyName("status")] string Value,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
            string? ReturnUrl = null,
        [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Email = null
    )
    {
        public const string Pending = "pending";
        public const string Changed = "changed";
        public const string ContinuedElsewhere = "continuedElsewhere";
    }
}
