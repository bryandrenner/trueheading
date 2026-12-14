namespace B2cStarter.ServiceDefaults;

/// <summary>What's wrong with one field, as a stable code, and in English.</summary>
/// <param name="Field">
/// The field's name, as the request's JSON or query names it, such as <c>displayName</c>.
/// </param>
/// <param name="Code">
/// What's wrong, which a client words in its user's language: one of
/// <see cref="FieldErrorCodes"/>, or one of the field's own, such as <c>taken</c>.
/// </param>
/// <param name="Message">What's wrong, in English.</param>
public sealed record FieldError(string Field, string Code, string Message);

/// <summary>The codes that any field's error can have.</summary>
/// <remarks>As <see cref="ProblemCodes"/> are, they're part of the contract: never rename one.</remarks>
public static class FieldErrorCodes
{
    /// <summary>It's required, and was left out.</summary>
    public const string Required = "required";

    /// <summary>It isn't what the field takes, such as a rank that isn't a whole number.</summary>
    public const string Invalid = "invalid";
}
