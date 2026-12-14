using System.ComponentModel.DataAnnotations;

namespace B2cStarter.Identity.Oidc;

/// <summary>
/// The OIDC clients that the identity host registers when it starts, each keyed by its
/// client ID, such as <c>OidcClients__web-client__ClientSecret</c>. Each is a
/// confidential client, such as a BFF, which signs in with the authorization code flow
/// and PKCE, and may refresh its tokens.
/// </summary>
/// <example>
/// <code>
/// OidcClients__web-client__ClientSecret=a-long-random-secret
/// OidcClients__web-client__RedirectUris__0=https://app.example.com/signin-oidc
/// OidcClients__web-client__PostSignOutRedirectUris__0=https://app.example.com/signout-callback-oidc
/// </code>
/// </example>
internal sealed class OidcClientsOptions : IValidatableObject
{
    public const string SectionName = "OidcClients";

    /// <summary>Each client, by its client ID.</summary>
    [ConfigurationKeyName(SectionName)]
    public Dictionary<string, OidcClientOptions> Clients { get; } = [];

    // Data annotations don't reach into a dictionary's values, so this validates each.
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        foreach (var (clientId, client) in Clients)
        {
            var prefix = $"{SectionName}__{clientId}";

            if (string.IsNullOrWhiteSpace(client.ClientSecret))
            {
                yield return new ValidationResult(
                    $"Set {prefix}__ClientSecret, since every client is confidential."
                );
            }

            if (client.RedirectUris.Count == 0)
            {
                yield return new ValidationResult(
                    $"Set {prefix}__RedirectUris__0 to where the client receives its authorization code."
                );
            }

            foreach (
                var uri in client
                    .RedirectUris.Concat(client.PostSignOutRedirectUris)
                    .Where(uri => !IsAbsoluteHttpUri(uri))
            )
            {
                yield return new ValidationResult(
                    $"{prefix} has a redirect URI that isn't an absolute HTTP or HTTPS URI: {uri}"
                );
            }
        }
    }

    // On Unix, `Uri.TryCreate` takes a path, such as `/callback`, as an absolute `file:`
    // URI, so the scheme is checked too.
    private static bool IsAbsoluteHttpUri(string uri) =>
        Uri.TryCreate(uri, UriKind.Absolute, out var parsed)
        && (parsed.Scheme == Uri.UriSchemeHttps || parsed.Scheme == Uri.UriSchemeHttp);
}

/// <summary>One confidential OIDC client.</summary>
internal sealed class OidcClientOptions
{
    /// <summary>
    /// The secret the client authenticates with. OpenIddict keeps only its hash.
    /// </summary>
    public string ClientSecret { get; set; } = "";

    /// <summary>
    /// Where the client may receive an authorization code. Each is an absolute URI, and
    /// a request must name one of them exactly.
    /// </summary>
    public List<string> RedirectUris { get; } = [];

    /// <summary>Where the client may send a browser after signing out.</summary>
    public List<string> PostSignOutRedirectUris { get; } = [];
}
