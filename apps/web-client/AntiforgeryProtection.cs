using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Http.HttpResults;

namespace B2cStarter.WebClient;

/// <summary>
/// Stops another site from making a signed-in browser change something. The SPA asks the
/// BFF for a token, which only a page from this origin can read, and sends it back in a
/// header with each call that changes state. The BFF checks it against a cookie of its own.
/// </summary>
/// <remarks>
/// ASP.NET Core's <c>UseAntiforgery</c> doesn't do this. It only records the result, for
/// form binding to act on, and a forwarded request is never bound.
/// </remarks>
internal static partial class AntiforgeryProtection
{
    public const string HeaderName = "X-XSRF-TOKEN";
    public const string TokenPath = "/bff/antiforgery-token";

    // Clients branch on it to ask for a new token, such as once the session has changed.
    public const string InvalidTokenCode = "invalidAntiforgeryToken";

    public static WebApplicationBuilder AddAntiforgeryProtection(this WebApplicationBuilder builder)
    {
        var isDevelopment = builder.Environment.IsDevelopment();

        builder.Services.AddAntiforgery(options =>
        {
            options.HeaderName = HeaderName;

            // `http://localhost` needs it unsecured, and only there.
            options.Cookie.SecurePolicy = isDevelopment
                ? CookieSecurePolicy.SameAsRequest
                : CookieSecurePolicy.Always;

            // A forwarded body is the API's to read, and reading a form here would use it up.
            options.SuppressReadingTokenFromFormBody = true;

            // So that the service defaults' stricter `DENY` applies, rather than `SAMEORIGIN`.
            options.SuppressXFrameOptionsHeader = true;
        });

        return builder;
    }

    public static WebApplication MapAntiforgeryToken(this WebApplication app)
    {
        app.MapGet(TokenPath, GetToken);

        return app;
    }

    /// <summary>
    /// Answers a request that changes state, and has no valid token, with a problem, which
    /// also stops YARP from forwarding it.
    /// </summary>
    public static async ValueTask RejectUnlessValidAsync(HttpContext context)
    {
        if (IsSafe(context.Request.Method))
        {
            return;
        }

        var antiforgery = context.RequestServices.GetRequiredService<IAntiforgery>();
        if (await antiforgery.IsRequestValidAsync(context))
        {
            return;
        }

        LogRejected(
            context
                .RequestServices.GetRequiredService<ILoggerFactory>()
                .CreateLogger(nameof(AntiforgeryProtection)),
            context.Request.Method,
            context.Request.Path
        );
        await CodedProblems
            .Of(
                StatusCodes.Status400BadRequest,
                InvalidTokenCode,
                "The request's antiforgery token is missing or invalid."
            )
            .ExecuteAsync(context);
    }

    private static Ok<AntiforgeryToken> GetToken(IAntiforgery antiforgery, HttpContext context)
    {
        var tokens = antiforgery.GetAndStoreTokens(context);

        return TypedResults.Ok(new AntiforgeryToken(tokens.RequestToken!));
    }

    // Lists what's safe, rather than what changes state, so that a method no one thought of
    // needs a token.
    private static bool IsSafe(string method) =>
        HttpMethods.IsGet(method)
        || HttpMethods.IsHead(method)
        || HttpMethods.IsOptions(method)
        || HttpMethods.IsTrace(method);

    [LoggerMessage(
        EventId = 3101,
        Level = LogLevel.Warning,
        Message = "Rejected {Method} {Path}, whose antiforgery token is missing or invalid."
    )]
    private static partial void LogRejected(ILogger logger, string method, string path);

    /// <param name="RequestToken">What to send back in the header.</param>
    private sealed record AntiforgeryToken(string RequestToken);
}
