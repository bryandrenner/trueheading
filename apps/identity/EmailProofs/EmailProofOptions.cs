using System.ComponentModel.DataAnnotations;

namespace B2cStarter.Identity.EmailProofs;

/// <summary>
/// Proving an email, to sign in or to change it: where the links point, and how many
/// emails and requests each flow allows. Locally, the AppHost sets the URL.
/// </summary>
/// <example>
/// <code>
/// SignIn__PublicUrl=https://auth.example.com
/// SignIn__EmailsPerAddressPerDay=10
/// SignIn__RequestsPerIpPerHour=20
/// </code>
/// </example>
internal sealed class EmailProofOptions : IValidatableObject
{
    // Named for signing in, though changing an email uses them too, since operators set
    // them by this name.
    public const string SectionName = "SignIn";

    /// <summary>
    /// The identity host's URL, as browsers reach it, which each link points to.
    /// It's set, rather than taken from each request's <c>Host</c> header, so that no one
    /// can have the identity host email a link to a host of theirs.
    /// </summary>
    [Required(
        ErrorMessage = "Set SignIn__PublicUrl to the identity host's URL, as browsers reach it, such as https://auth.example.com, which sign-in links point to."
    )]
    public Uri? PublicUrl { get; set; }

    /// <summary>
    /// How many of a flow's emails one address may be sent in 24 hours, so that the form can't
    /// flood an inbox. It also bounds how many codes a browser that isn't the inbox
    /// owner's can guess, at five a code.
    /// </summary>
    [Range(1, 1000, ErrorMessage = "Set SignIn__EmailsPerAddressPerDay to between 1 and 1000.")]
    public int EmailsPerAddressPerDay { get; set; } = 10;

    /// <summary>
    /// How many of a flow's emails one IP address may ask for in an hour, whatever they're
    /// for. Each instance counts its own.
    /// </summary>
    [Range(1, 100_000, ErrorMessage = "Set SignIn__RequestsPerIpPerHour to between 1 and 100000.")]
    public int RequestsPerIpPerHour { get; set; } = 20;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (
            PublicUrl is not null
            && !(
                PublicUrl.IsAbsoluteUri
                && (PublicUrl.Scheme == Uri.UriSchemeHttps || PublicUrl.Scheme == Uri.UriSchemeHttp)
            )
        )
        {
            yield return new ValidationResult(
                $"Set SignIn__PublicUrl to an absolute HTTP or HTTPS URL, rather than {PublicUrl}."
            );
        }
    }
}
