using System.Diagnostics.CodeAnalysis;
using System.Text;
using B2cStarter.Database;

namespace B2cStarter.Api.Joining;

/// <summary>
/// What a user is called, as they gave it: trimmed, and normalized to NFC, so that the
/// same name typed two ways, such as with a precomposed or a combining accent, is stored
/// the same. It's one line, of at most <see cref="MaxLength"/> characters.
/// </summary>
public sealed record DisplayName
{
    public const int MaxLength = User.DisplayNameMaxLength;

    /// <summary>
    /// The code of the one error that a display name's field can have, which a client words
    /// in its user's language.
    /// </summary>
    public const string InvalidCode = "invalid";

    /// <summary>What's wrong with a name that <see cref="TryParse"/> refuses, in English.</summary>
    public static string Refusal { get; } =
        $"Enter a name of 1 to {MaxLength} characters, on one line.";

    private DisplayName(string value) => Value = value;

    public string Value { get; }

    public static bool TryParse(string? input, [NotNullWhen(true)] out DisplayName? name)
    {
        name = null;
        if (input is null)
        {
            return false;
        }

        var value = input.Trim().Normalize(NormalizationForm.FormC);
        if (value.Length is 0 or > MaxLength || value.Any(char.IsControl))
        {
            return false;
        }

        name = new DisplayName(value);
        return true;
    }

    /// <summary>
    /// Stops the API at startup unless it can normalize text, which it can't in .NET's
    /// invariant globalization mode, where normalizing silently does nothing. The API's
    /// image is the chiseled <c>-extra</c> variant, which has ICU, for this.
    /// </summary>
    /// <exception cref="InvalidOperationException">Normalizing doesn't work.</exception>
    public static void EnsureNormalizationWorks()
    {
        // `é` as `e` and a combining acute accent, then precomposed.
        if ("é".Normalize(NormalizationForm.FormC) != "é")
        {
            throw new InvalidOperationException(
                "The API can't normalize text to NFC, so it can't store what users type. It needs ICU: remove InvariantGlobalization from its project, and run it on an image that has ICU, such as the noble-chiseled-extra variant."
            );
        }
    }

    public override string ToString() => Value;
}
