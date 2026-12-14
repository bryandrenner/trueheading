using System.ComponentModel.DataAnnotations;
using B2cStarter.Database;

namespace B2cStarter.Api.Joining;

/// <summary>
/// What joining asks of a person: the minimum age they attest to, and the current
/// versions of the terms and the privacy policy, which they accept. The minimum age and
/// the versions are in <c>appsettings.json</c>, where the public website's pages read the
/// versions too, so change a version there with its document. The documents' URLs, and
/// the product's homepage's, which the join status names for the web client's footer,
/// differ by environment, so the AppHost sets them locally.
/// </summary>
internal sealed class JoinOptions
{
    public const string SectionName = "Join";

    /// <summary>
    /// The age, in years, that a person attests they're at least. See "Minimum age", in
    /// the product vision, before lowering it.
    /// </summary>
    [Range(1, 150, ErrorMessage = "Set Join__MinimumAge to the minimum age, in years, such as 18.")]
    public int MinimumAge { get; set; }

    /// <summary>The terms' current version, which every user must have accepted.</summary>
    [Required(ErrorMessage = "Set Join__TermsVersion to the terms' current version.")]
    [MaxLength(
        LegalAcceptance.VersionMaxLength,
        ErrorMessage = "Set Join__TermsVersion to at most 64 characters."
    )]
    public string TermsVersion { get; set; } = "";

    /// <summary>Where the terms are, which the web client links to.</summary>
    [Required(ErrorMessage = "Set Join__TermsUrl to the terms' URL.")]
    [Url(ErrorMessage = "Set Join__TermsUrl to an absolute URL.")]
    public string TermsUrl { get; set; } = "";

    /// <summary>
    /// The privacy policy's current version, which every user must have accepted.
    /// </summary>
    [Required(
        ErrorMessage = "Set Join__PrivacyPolicyVersion to the privacy policy's current version."
    )]
    [MaxLength(
        LegalAcceptance.VersionMaxLength,
        ErrorMessage = "Set Join__PrivacyPolicyVersion to at most 64 characters."
    )]
    public string PrivacyPolicyVersion { get; set; } = "";

    /// <summary>Where the privacy policy is, which the web client links to.</summary>
    [Required(ErrorMessage = "Set Join__PrivacyPolicyUrl to the privacy policy's URL.")]
    [Url(ErrorMessage = "Set Join__PrivacyPolicyUrl to an absolute URL.")]
    public string PrivacyPolicyUrl { get; set; } = "";

    /// <summary>
    /// Where the product's homepage is, on the public website, which the web client's
    /// footer links to.
    /// </summary>
    [Required(ErrorMessage = "Set Join__HomepageUrl to the product's homepage's URL.")]
    [Url(ErrorMessage = "Set Join__HomepageUrl to an absolute URL.")]
    public string HomepageUrl { get; set; } = "";

    /// <summary>The current version of a document.</summary>
    public string CurrentVersion(LegalDocument document) =>
        document == LegalDocument.Terms ? TermsVersion : PrivacyPolicyVersion;
}
