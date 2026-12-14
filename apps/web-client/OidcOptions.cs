using System.ComponentModel.DataAnnotations;

namespace B2cStarter.WebClient;

/// <summary>
/// How the BFF signs in through the identity host, as one of its confidential OIDC
/// clients. The AppHost sets them, registering the same client with the identity host,
/// with a secret it generates.
/// </summary>
internal sealed class OidcOptions
{
    public const string SectionName = "Oidc";

    /// <summary>
    /// The identity host's URL, as the browser reaches it, which is its issuer, and where
    /// its discovery document is.
    /// </summary>
    [Required(ErrorMessage = "Set Oidc__Authority to the identity host's URL.")]
    [Url(ErrorMessage = "Set Oidc__Authority to an absolute URL.")]
    public string Authority { get; set; } = "";

    [Required(
        ErrorMessage = "Set Oidc__ClientId to the client ID that the identity host knows the BFF by."
    )]
    public string ClientId { get; set; } = "";

    [Required(
        ErrorMessage = "Set Oidc__ClientSecret to the secret that the identity host has for the BFF."
    )]
    public string ClientSecret { get; set; } = "";
}
