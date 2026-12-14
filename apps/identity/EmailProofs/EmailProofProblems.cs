using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Http.HttpResults;

namespace B2cStarter.Identity.EmailProofs;

/// <summary>
/// The problems that every email proof answers with, whatever it's for. Each flow adds
/// its own.
/// </summary>
internal static class EmailProofProblems
{
    /// <summary>
    /// The <c>code</c> of each problem that every proof shares, which the sign-in UI
    /// branches on.
    /// </summary>
    internal static class Codes
    {
        public const string NotSent = "emailNotSent";
        public const string WrongCode = "wrongCode";
        public const string TooManyWrongCodes = "tooManyWrongCodes";
    }

    /// <summary>
    /// The email couldn't be sent. It says nothing about why, since that's for the log.
    /// </summary>
    public static ProblemHttpResult NotSent() =>
        CodedProblems.Of(
            StatusCodes.Status503ServiceUnavailable,
            Codes.NotSent,
            "The email couldn't be sent. Try again in a few minutes."
        );

    public static ProblemHttpResult WrongCode(int attemptsLeft) =>
        CodedProblems.Of(
            StatusCodes.Status400BadRequest,
            Codes.WrongCode,
            "That code isn't right. Check the email, and try again.",
            new Dictionary<string, object?> { ["attemptsLeft"] = attemptsLeft }
        );

    public static ProblemHttpResult TooManyWrongCodes() =>
        CodedProblems.Of(
            StatusCodes.Status400BadRequest,
            Codes.TooManyWrongCodes,
            "Too many wrong codes were entered. Ask for a new email."
        );

    /// <summary>What the visitor typed isn't an email address.</summary>
    public static ValidationProblem InvalidEmail() =>
        FieldProblems.Of([
            new(
                "email",
                FieldErrorCodes.Invalid,
                "Enter an email address, such as you@example.com."
            ),
        ]);

    /// <summary>What the visitor typed can't be a code, so it doesn't count as a wrong one.</summary>
    public static ValidationProblem InvalidCode() =>
        FieldProblems.Of([
            new(
                "code",
                FieldErrorCodes.Invalid,
                $"Enter the {EmailProofSecrets.CodeLength}-digit code from the email."
            ),
        ]);

    public static ValidationProblem MissingToken() =>
        FieldProblems.Of([new("token", FieldErrorCodes.Required, "Send the token from the link.")]);
}
