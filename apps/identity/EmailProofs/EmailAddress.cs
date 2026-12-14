using System.Diagnostics.CodeAnalysis;
using System.Net.Mail;
using System.Text;
using B2cStarter.Email;

namespace B2cStarter.Identity.EmailProofs;

/// <summary>
/// An email address that a visitor gave, trimmed and normalized to NFC, so that the same
/// address typed two ways, such as with a precomposed or a combining accent, is one
/// address. Identity's lookup normalizer then compares it ignoring case.
/// </summary>
internal sealed record EmailAddress
{
    // The most that SMTP's path allows (RFC 5321, section 4.5.3.1.3).
    public const int MaxLength = 254;

    private EmailAddress(string value) => Value = value;

    public string Value { get; }

    /// <summary>
    /// Parses what a visitor typed, failing for anything that isn't one address alone,
    /// such as one with a display name, or two addresses.
    /// </summary>
    public static bool TryParse(string? input, [NotNullWhen(true)] out EmailAddress? email)
    {
        email = null;
        if (string.IsNullOrWhiteSpace(input))
        {
            return false;
        }

        // .NET's parser and MimeKit's, which sends it, each accept a little that the
        // other refuses, such as a local part that ends with a dot.
        var value = input.Trim().Normalize(NormalizationForm.FormC);
        if (
            value.Length > MaxLength
            || !MailAddress.TryCreate(value, out var parsed)
            || parsed.Address != value
            || !EmailRecipients.CanSendTo(value)
        )
        {
            return false;
        }

        email = new EmailAddress(value);
        return true;
    }

    /// <summary>
    /// Stops the host at startup unless it can normalize text, which it can't in .NET's
    /// invariant globalization mode, where normalizing silently does nothing. The identity
    /// host's image is the chiseled <c>-extra</c> variant, which has ICU, for this.
    /// </summary>
    /// <exception cref="InvalidOperationException">Normalizing doesn't work.</exception>
    public static void EnsureNormalizationWorks()
    {
        // `é` as `e` and a combining acute accent, then precomposed.
        if ("e\u0301".Normalize(NormalizationForm.FormC) != "\u00e9")
        {
            throw new InvalidOperationException(
                "The identity host can't normalize text to NFC, so it can't compare emails. It needs ICU: remove InvariantGlobalization from its project, and run it on an image that has ICU, such as the noble-chiseled-extra variant."
            );
        }
    }

    public override string ToString() => Value;
}
