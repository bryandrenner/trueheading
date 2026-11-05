using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography.X509Certificates;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Options;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// The identity host as it runs outside Development, with its signing and encryption
/// certificates from its settings, rather than development certificates, and HTTPS
/// required.
/// </summary>
public sealed class OutsideDevelopmentTests(IdentityFactory factory)
    : IClassFixture<IdentityFactory>
{
    private static readonly string Signing = TestCertificates.NewBase64Pkcs12("signing");
    private static readonly string Encryption = TestCertificates.NewBase64Pkcs12("encryption");

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task SigningKeys_AreTheConfiguredCertificates()
    {
        using var production = InProduction(Signing, Encryption);
        using var client = HttpsClient(production);
        var discovery = await client.GetFromJsonAsync<JsonElement>(
            "/.well-known/openid-configuration",
            CancellationToken
        );

        var keys = await client.GetFromJsonAsync<JsonElement>(
            discovery.GetProperty("jwks_uri").GetString(),
            CancellationToken
        );

        var key = Assert.Single(keys.GetProperty("keys").EnumerateArray());
        using var certificate = X509CertificateLoader.LoadPkcs12(
            Convert.FromBase64String(Signing),
            password: null
        );
        Assert.Equal(
            Convert.ToBase64String(certificate.RawData),
            key.GetProperty("x5c")[0].GetString()
        );
    }

    // Deployed, TLS ends at the load balancer, which the live epic forwards. Until then,
    // a plain HTTP request to an OIDC endpoint is refused.
    [Fact]
    public async Task Discovery_OverPlainHttp_IsRefused()
    {
        using var production = InProduction(Signing, Encryption);
        using var client = production.CreateClient();

        using var response = await client.GetAsync(
            "/.well-known/openid-configuration",
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Response_SendsStrictTransportSecurity()
    {
        using var production = InProduction(Signing, Encryption);
        using var client = HttpsClient(production);

        using var response = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal(
            "max-age=31536000; includeSubDomains",
            string.Join(", ", response.Headers.GetValues("Strict-Transport-Security"))
        );
    }

    [Theory]
    [InlineData("", "encryption", "OidcCertificates__Signing")]
    [InlineData("signing", "", "OidcCertificates__Encryption")]
    public void MissingCertificate_FailsStartup_NamingTheSetting(
        string signing,
        string encryption,
        string setting
    )
    {
        using var production = InProduction(
            signing.Length == 0 ? "" : Signing,
            encryption.Length == 0 ? "" : Encryption
        );

        var error = Assert.Throws<OptionsValidationException>(() => production.CreateClient());

        Assert.Contains(setting, error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void MalformedCertificate_FailsStartup_NamingTheSetting()
    {
        using var production = InProduction("not a certificate", Encryption);

        var error = Assert.Throws<OptionsValidationException>(() => production.CreateClient());

        Assert.Contains(
            "OidcCertificates__Signing isn't a PKCS #12 file",
            error.Message,
            StringComparison.Ordinal
        );
    }

    [Fact]
    public void CertificateWithoutItsPrivateKey_FailsStartup_NamingTheSetting()
    {
        using var production = InProduction(
            Signing,
            TestCertificates.NewBase64WithoutPrivateKey("encryption")
        );

        var error = Assert.Throws<OptionsValidationException>(() => production.CreateClient());

        Assert.Contains(
            "OidcCertificates__Encryption has no private key",
            error.Message,
            StringComparison.Ordinal
        );
    }

    private WebApplicationFactory<Program> InProduction(string signing, string encryption) =>
        factory.WithWebHostBuilder(builder =>
            builder
                .UseEnvironment("Production")
                .UseSetting("OidcCertificates:Signing", signing)
                .UseSetting("OidcCertificates:Encryption", encryption)
        );

    private static HttpClient HttpsClient(WebApplicationFactory<Program> factory) =>
        factory.CreateClient(
            new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") }
        );
}
