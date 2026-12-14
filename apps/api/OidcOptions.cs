using System.ComponentModel.DataAnnotations;

namespace B2cStarter.Api;

/// <summary>
/// Which identity host's access tokens the API accepts. The AppHost sets it.
/// </summary>
internal sealed class OidcOptions
{
    public const string SectionName = "Oidc";

    /// <summary>
    /// The identity host's URL, as its clients reach it, which is its tokens' issuer, and
    /// where its discovery document is.
    /// </summary>
    [Required(ErrorMessage = "Set Oidc__Authority to the identity host's URL.")]
    [Url(ErrorMessage = "Set Oidc__Authority to an absolute URL.")]
    public string Authority { get; set; } = "";
}
