using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

namespace B2cStarter.ServiceDefaults;

/// <summary>
/// A problem with a more specific cause than its status, which its <c>code</c> names, as
/// <see cref="ProblemCodes"/> describes. For what's wrong with a request's fields, use
/// <see cref="FieldProblems"/>.
/// </summary>
public static class CodedProblems
{
    /// <param name="status">The HTTP status.</param>
    /// <param name="code">The stable code that a client branches on.</param>
    /// <param name="title">What's wrong, in English.</param>
    /// <param name="extensions">Whatever else the client needs, by name, if anything.</param>
    /// <example>
    /// <code>
    /// return CodedProblems.Of(
    ///     StatusCodes.Status409Conflict,
    ///     "teamNameTaken",
    ///     "Another team has that name."
    /// );
    /// </code>
    /// </example>
    public static ProblemHttpResult Of(
        int status,
        string code,
        string title,
        IReadOnlyDictionary<string, object?>? extensions = null
    ) =>
        TypedResults.Problem(
            statusCode: status,
            title: title,
            extensions: new Dictionary<string, object?>(
                extensions ?? new Dictionary<string, object?>()
            )
            {
                [ProblemCodes.ExtensionKey] = code,
            }
        );
}
