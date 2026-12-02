using Microsoft.AspNetCore.Http;

namespace B2cStarter.ServiceDefaults;

/// <summary>
/// The stable <c>code</c> in every problem details response. Clients branch
/// on it, rather than on <c>title</c> or <c>detail</c>, which may be reworded
/// or localized. Codes are camelCase, so that a client can use one as the
/// last segment of a message key, such as <c>errors.notFound</c>.
/// </summary>
/// <remarks>
/// A code is part of the API's contract: never rename one. An endpoint that
/// returns a problem with a more specific cause sets its own code, such as
/// <c>teamNameTaken</c>, in the problem's <c>Extensions</c>, and this doesn't
/// overwrite it.
/// </remarks>
public static class ProblemCodes
{
    public const string ExtensionKey = "code";

    public const string BadRequest = "badRequest";
    public const string Unauthorized = "unauthorized";
    public const string Forbidden = "forbidden";
    public const string NotFound = "notFound";
    public const string MethodNotAllowed = "methodNotAllowed";
    public const string Conflict = "conflict";
    public const string PreconditionFailed = "preconditionFailed";
    public const string UnsupportedMediaType = "unsupportedMediaType";
    public const string PreconditionRequired = "preconditionRequired";
    public const string TooManyRequests = "tooManyRequests";
    public const string ClientError = "clientError";
    public const string InternalError = "internalError";
    public const string ServiceUnavailable = "serviceUnavailable";
    public const string ServerError = "serverError";

    /// <summary>
    /// The code for a problem whose only known cause is its HTTP status.
    /// </summary>
    /// <param name="status">An error status, from 400 to 599.</param>
    public static string ForStatus(int status)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(status, StatusCodes.Status400BadRequest);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(status, 599);

        return status switch
        {
            StatusCodes.Status400BadRequest => BadRequest,
            StatusCodes.Status401Unauthorized => Unauthorized,
            StatusCodes.Status403Forbidden => Forbidden,
            StatusCodes.Status404NotFound => NotFound,
            StatusCodes.Status405MethodNotAllowed => MethodNotAllowed,
            StatusCodes.Status409Conflict => Conflict,
            StatusCodes.Status412PreconditionFailed => PreconditionFailed,
            StatusCodes.Status415UnsupportedMediaType => UnsupportedMediaType,
            StatusCodes.Status428PreconditionRequired => PreconditionRequired,
            StatusCodes.Status429TooManyRequests => TooManyRequests,
            StatusCodes.Status500InternalServerError => InternalError,
            StatusCodes.Status503ServiceUnavailable => ServiceUnavailable,
            < StatusCodes.Status500InternalServerError => ClientError,
            _ => ServerError,
        };
    }

    // Runs as each problem details response is written, after ASP.NET Core
    // has set its status and `traceId`.
    internal static void AddCode(ProblemDetailsContext context)
    {
        var status = context.ProblemDetails.Status ?? context.HttpContext.Response.StatusCode;
        context.ProblemDetails.Extensions.TryAdd(ExtensionKey, ForStatus(status));
    }
}
