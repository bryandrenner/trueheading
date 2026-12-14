using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Http.HttpResults;

namespace B2cStarter.Identity.EmailProofs;

/// <summary>
/// The problems that every email proof answers with, whatever it's for. Each flow adds
/// its own, with <see cref="Coded"/>.
/// </summary>
internal static class EmailProofProblems
{
    /// <summary>
    /// The <c>code</c> of each problem that every proof shares, which the sign-in UI
    /// branches on.
    /// </summary>
    public static class Codes
    {
        public const string WrongCode = "wrongCode";
        public const string TooManyWrongCodes = "tooManyWrongCodes";
    }

    /// <summary>A problem with a <c>code</c> that the UI branches on.</summary>
    public static ProblemHttpResult Coded(
        int status,
        string code,
        string title,
        Dictionary<string, object?>? extensions = null
    )
    {
        extensions ??= [];
        extensions[ProblemCodes.ExtensionKey] = code;

        return TypedResults.Problem(statusCode: status, title: title, extensions: extensions);
    }

    public static ProblemHttpResult WrongCode(int attemptsLeft) =>
        Coded(
            StatusCodes.Status400BadRequest,
            Codes.WrongCode,
            "That code isn't right. Check the email, and try again.",
            new Dictionary<string, object?> { ["attemptsLeft"] = attemptsLeft }
        );

    public static ProblemHttpResult TooManyWrongCodes() =>
        Coded(
            StatusCodes.Status400BadRequest,
            Codes.TooManyWrongCodes,
            "Too many wrong codes were entered. Ask for a new email."
        );

    /// <summary>What the visitor typed isn't an email address.</summary>
    public static ValidationProblem InvalidEmail() =>
        InvalidField("email", "Enter an email address, such as you@example.com.");

    /// <summary>What the visitor typed can't be a code, so it doesn't count as a wrong one.</summary>
    public static ValidationProblem InvalidCode() =>
        InvalidField(
            "code",
            $"Enter the {EmailProofSecrets.CodeLength}-digit code from the email."
        );

    public static ValidationProblem MissingToken() =>
        InvalidField("token", "Send the token from the link.");

    private static ValidationProblem InvalidField(string field, string message) =>
        TypedResults.ValidationProblem(new Dictionary<string, string[]> { [field] = [message] });
}
