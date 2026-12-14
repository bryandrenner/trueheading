using B2cStarter.Identity.EmailProofs;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;

namespace B2cStarter.Identity.SignIn;

/// <summary>
/// What the sign-in UI calls to sign in with an email: asking for the email, then
/// bringing back its link or its code. Once either proves the email, the browser is
/// signed in to the identity host, with Identity's cookie.
/// </summary>
/// <remarks>
/// Each takes a JSON body, so that another site can't make a browser call one: a form
/// can't send JSON, and the browser won't let a script on another origin send it without
/// a CORS preflight, which the identity host doesn't answer. Routing passes over these
/// for a body of another type, which the <c>/api</c> prefix's catch-all answers with a
/// <c>404</c>, rather than the Vite dev server's forwarder, or the sign-in UI. The browser
/// binding cookie is <c>SameSite=Strict</c> too.
/// </remarks>
internal static partial class EmailSignInEndpoints
{
    public const string RequestPath = "/api/sign-in/email";
    public const string CodePath = "/api/sign-in/code";
    public const string LinkPath = "/api/sign-in/link";
    public const string LinkEmailPath = "/api/sign-in/link/email";

    /// <summary>
    /// The sign-in UI's page for a browser that's signed in with no client to return to.
    /// </summary>
    public const string SignedInPath = "/signed-in";

    /// <summary>
    /// Holds the random value that binds a code to the browser that asked for it.
    /// </summary>
    public const string BrowserBindingCookie = "sign_in_browser";

    /// <summary>
    /// The <c>code</c> of each problem that the sign-in UI branches on, besides those that
    /// every email proof shares, such as <c>wrongCode</c>.
    /// </summary>
    public static class Codes
    {
        public const string TooManyEmails = "tooManySignInEmails";
        public const string Expired = "signInExpired";
    }

    private const string ApiPrefix = "/api";
    private const string CookiePath = "/api/sign-in";
    private const string PerIpPolicy = "sign-in-email-per-ip";

    /// <remarks>After <c>AddEmailProofs</c>, whose options, email, and rate limiter it uses.</remarks>
    public static WebApplicationBuilder AddEmailSignIn(this WebApplicationBuilder builder)
    {
        builder.Services.AddScoped<EmailSignIn>();
        builder.Services.Configure<RateLimiterOptions>(limiter =>
            limiter.AddPolicy(PerIpPolicy, EmailProofLimits.PerIpPartition)
        );

        return builder;
    }

    public static WebApplication MapEmailSignIn(this WebApplication app)
    {
        app.MapPost(RequestPath, RequestEmailAsync).RequireRateLimiting(PerIpPolicy);
        app.MapPost(CodePath, RedeemCodeAsync);
        app.MapPost(LinkPath, RedeemLinkAsync);

        // A POST, though it changes nothing, so that the token travels in a body, rather
        // than in a URL that logs and traces would record.
        app.MapPost(LinkEmailPath, EmailForLinkAsync);

        // So that a path under the prefix that nothing serves, or a request that one of
        // the above refuses to match, such as for a body that isn't JSON, gets a 404,
        // rather than the sign-in UI, which every other path goes to.
        app.Map($"{ApiPrefix}/{{**path}}", () => TypedResults.NotFound());

        return app;
    }

    private static async Task<
        Results<NoContent, ValidationProblem, ProblemHttpResult>
    > RequestEmailAsync(
        EmailRequest request,
        EmailSignIn signIn,
        HttpContext context,
        ILoggerFactory loggers,
        CancellationToken cancellationToken
    )
    {
        if (!EmailAddress.TryParse(request.Email, out var email))
        {
            return EmailProofProblems.InvalidEmail();
        }

        // So that signing in can't send a browser to another site.
        var returnUrl = request.ReturnUrl;
        if (returnUrl is not null && !RedirectHttpResult.IsLocalUrl(returnUrl))
        {
            LogNonLocalReturnUrl(loggers.CreateLogger(typeof(EmailSignInEndpoints)));
            returnUrl = null;
        }

        switch (await signIn.RequestAsync(email, returnUrl, cancellationToken))
        {
            case SignInRequestResult.Sent sent:
                SetBrowserBinding(context, sent.BrowserBinding);
                return TypedResults.NoContent();

            case SignInRequestResult.TooManyEmails tooMany:
                EmailProofLimits.SetRetryAfter(context.Response, tooMany.RetryAfter);
                return EmailProofProblems.Coded(
                    StatusCodes.Status429TooManyRequests,
                    Codes.TooManyEmails,
                    "This address has been sent too many sign-in emails. Try again later."
                );

            case SignInRequestResult.NotSent notSent:
                return TypedResults.Problem(notSent.Problem);

            default:
                throw new InvalidOperationException("A sign-in request ended in a way it can't.");
        }
    }

    private static async Task<
        Results<Ok<SignedIn>, ValidationProblem, ProblemHttpResult>
    > RedeemCodeAsync(
        CodeRequest request,
        EmailSignIn signIn,
        SignInManager<IdentityUser<Guid>> signIns,
        HttpContext context,
        CancellationToken cancellationToken
    )
    {
        if (!EmailProofSecrets.TryParseCode(request.Code, out var code))
        {
            return EmailProofProblems.InvalidCode();
        }

        // Missing in a browser that didn't ask for this code, and once its lifetime is up.
        if (
            !context.Request.Cookies.TryGetValue(BrowserBindingCookie, out var browserBinding)
            || string.IsNullOrEmpty(browserBinding)
        )
        {
            return ExpiredProblem();
        }

        return await SignInAsync(
            await signIn.RedeemCodeAsync(browserBinding, code, cancellationToken),
            signIns,
            context
        );
    }

    private static async Task<
        Results<Ok<SignedIn>, ValidationProblem, ProblemHttpResult>
    > RedeemLinkAsync(
        LinkRequest request,
        EmailSignIn signIn,
        SignInManager<IdentityUser<Guid>> signIns,
        HttpContext context,
        CancellationToken cancellationToken
    )
    {
        if (string.IsNullOrEmpty(request.Token))
        {
            return EmailProofProblems.MissingToken();
        }

        return await SignInAsync(
            await signIn.RedeemLinkAsync(request.Token, cancellationToken),
            signIns,
            context
        );
    }

    private static async Task<
        Results<Ok<LinkEmail>, ValidationProblem, ProblemHttpResult>
    > EmailForLinkAsync(
        LinkRequest request,
        EmailSignIn signIn,
        CancellationToken cancellationToken
    )
    {
        if (string.IsNullOrEmpty(request.Token))
        {
            return EmailProofProblems.MissingToken();
        }

        var email = await signIn.EmailForLinkAsync(request.Token, cancellationToken);

        return email is null ? ExpiredProblem() : TypedResults.Ok(new LinkEmail(email));
    }

    private static async Task<
        Results<Ok<SignedIn>, ValidationProblem, ProblemHttpResult>
    > SignInAsync(
        SignInProofResult proof,
        SignInManager<IdentityUser<Guid>> signIns,
        HttpContext context
    )
    {
        switch (proof)
        {
            case SignInProofResult.Proven proven:
                // Not persistent, so that it ends with the browser's session. A client,
                // such as the web client's BFF, keeps a session of its own.
                await signIns.SignInAsync(proven.Identity, isPersistent: false);
                context.Response.Cookies.Delete(
                    BrowserBindingCookie,
                    BrowserBindingOptions(context)
                );
                return TypedResults.Ok(new SignedIn(proven.ReturnUrl ?? SignedInPath));

            case SignInProofResult.WrongCode wrongCode:
                return EmailProofProblems.WrongCode(wrongCode.AttemptsLeft);

            case SignInProofResult.TooManyWrongCodes:
                return EmailProofProblems.TooManyWrongCodes();

            case SignInProofResult.Expired:
                return ExpiredProblem();

            default:
                throw new InvalidOperationException("A sign-in proof ended in a way it can't.");
        }
    }

    private static ProblemHttpResult ExpiredProblem() =>
        EmailProofProblems.Coded(
            StatusCodes.Status400BadRequest,
            Codes.Expired,
            "This link or code has expired, been used, or been replaced by a newer email. Ask for a new email."
        );

    private static void SetBrowserBinding(HttpContext context, string browserBinding) =>
        context.Response.Cookies.Append(
            BrowserBindingCookie,
            browserBinding,
            BrowserBindingOptions(context)
        );

    // Sent only to the sign-in endpoints, and only from this site, and lasting only as
    // long as the code does. `http://localhost` needs it unsecured, and only there.
    private static CookieOptions BrowserBindingOptions(HttpContext context) =>
        new()
        {
            HttpOnly = true,
            IsEssential = true,
            MaxAge = EmailProofRules.Lifetime,
            Path = CookiePath,
            SameSite = SameSiteMode.Strict,
            Secure =
                context.Request.IsHttps
                || !context.RequestServices.GetRequiredService<IHostEnvironment>().IsDevelopment(),
        };

    [LoggerMessage(
        EventId = 2101,
        Level = LogLevel.Warning,
        Message = "Ignored a sign-in request's return URL, which isn't local."
    )]
    private static partial void LogNonLocalReturnUrl(ILogger logger);

    /// <param name="ReturnUrl">A local URL, such as a client's authorization request.</param>
    private sealed record EmailRequest(string? Email, string? ReturnUrl);

    private sealed record CodeRequest(string? Code);

    private sealed record LinkRequest(string? Token);

    /// <param name="ReturnUrl">Where to send the browser next.</param>
    private sealed record SignedIn(string ReturnUrl);

    private sealed record LinkEmail(string Email);
}
