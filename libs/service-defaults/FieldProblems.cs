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

    public static ValidationProblem Of(IEnumerable<FieldError> errors)
    {
        var byField = errors.GroupBy(error => error.Field).ToList();

        return TypedResults.ValidationProblem(
            byField.ToDictionary(
                field => field.Key,
                field => field.Select(error => error.Message).ToArray()
            ),
            extensions: new Dictionary<string, object?>
            {
                [ErrorCodesExtensionKey] = byField.ToDictionary(
                    field => field.Key,
                    field => field.Select(error => error.Code).ToArray()
                ),
            }
        );
    }
}
