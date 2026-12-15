using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;

namespace B2cStarter.ServiceDefaults;

/// <summary>
/// A validation problem whose <c>errors</c> say what's wrong with each field, in English,
/// and whose <c>errorCodes</c> say the same as stable codes, by the same fields, in the
/// same order, so that a client words each in its user's language.
/// </summary>
public static class FieldProblems
{
    /// <summary>The problem's extension that holds each field's error codes.</summary>
    public const string ErrorCodesExtensionKey = "errorCodes";

    /// <summary>The problem's member that holds each field's errors, in English.</summary>
    public const string ErrorsKey = "errors";

    public static ValidationProblem Of(IEnumerable<FieldError> errors)
    {
        var byField = ByField(errors);

        return TypedResults.ValidationProblem(
            MessagesOf(byField),
            extensions: new Dictionary<string, object?>
            {
                [ErrorCodesExtensionKey] = CodesOf(byField),
            }
        );
    }

    /// <summary>
    /// A problem with a cause of its own, which its <c>code</c> names, as
    /// <see cref="CodedProblems"/> gives, whose <c>errors</c> and <c>errorCodes</c> say
    /// which fields are its cause, as <see cref="Of"/>'s do.
    /// </summary>
    /// <param name="status">The HTTP status.</param>
    /// <param name="code">The stable code that a client branches on.</param>
    /// <param name="title">What's wrong, in English.</param>
    /// <param name="errors">The error of each field that's the cause, at least one.</param>
    /// <exception cref="ArgumentException">There's no error.</exception>
    /// <example>
    /// <code>
    /// return FieldProblems.Coded(
    ///     StatusCodes.Status409Conflict,
    ///     "restoreConflict",
    ///     "Another item has a value of this one's.",
    ///     [new FieldError("rank", "taken", "Another item has this rank.")]
    /// );
    /// </code>
    /// </example>
    public static ProblemHttpResult Coded(
        int status,
        string code,
        string title,
        IEnumerable<FieldError> errors
    )
    {
        var byField = ByField(errors);
        if (byField.Count == 0)
        {
            throw new ArgumentException("A field's problem names at least one.", nameof(errors));
        }

        return CodedProblems.Of(
            status,
            code,
            title,
            new Dictionary<string, object?>
            {
                [ErrorsKey] = MessagesOf(byField),
                [ErrorCodesExtensionKey] = CodesOf(byField),
            }
        );
    }

    private static List<IGrouping<string, FieldError>> ByField(IEnumerable<FieldError> errors) =>
        [.. errors.GroupBy(error => error.Field)];

    private static Dictionary<string, string[]> MessagesOf(
        List<IGrouping<string, FieldError>> byField
    ) => byField.ToDictionary(field => field.Key, field => field.Select(e => e.Message).ToArray());

    private static Dictionary<string, string[]> CodesOf(
        List<IGrouping<string, FieldError>> byField
    ) => byField.ToDictionary(field => field.Key, field => field.Select(e => e.Code).ToArray());
}
