using System.Net;
using System.Text.RegularExpressions;

namespace B2cStarter.Identity.Image.Tests;

/// <summary>
/// The identity host's image, run as a deployment would run it: outside Development,
/// with its certificates from its settings, and holding the sign-in UI's real production
/// build. How the host behaves is covered by the component tests, in
/// <c>apps/identity-tests</c>.
/// </summary>
public sealed partial class IdentityImageTests(IdentityContainerFixture identity)
    : IClassFixture<IdentityContainerFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("/sign-in")]
    [InlineData("/no/such/route")]
    public async Task Route_GetsTheSignInUi(string path)
    {
        using var client = identity.CreateHttpClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains(
            """<div id="root">""",
            await response.Content.ReadAsStringAsync(CancellationToken)
        );
    }

    [Fact]
    public async Task EveryFileThePageNames_IsServedFromTheBuild()
    {
        using var client = identity.CreateHttpClient();
        var document = await client.GetStringAsync("/sign-in", CancellationToken);

        var assets = AssetReference().Matches(document).Select(match => match.Groups[1].Value);

        Assert.NotEmpty(assets);
        foreach (var asset in assets)
        {
            using var response = await client.GetAsync(asset, CancellationToken);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }
    }

    // The skin's files, from `libs/ui/public/`, outside `/assets`, so a build without one
    // would answer with the SPA's document, which the browser would refuse to use.
    [Theory]
    [InlineData("/color-scheme.js", "text/javascript")]
    [InlineData("/favicon.svg", "image/svg+xml")]
    public async Task SkinFile_ThePageNames_IsServedAsItsType(string path, string mediaType)
    {
        using var client = identity.CreateHttpClient();
        var document = await client.GetStringAsync("/sign-in", CancellationToken);
        Assert.Contains($"\"{path}\"", document);

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(mediaType, response.Content.Headers.ContentType?.MediaType);
    }

    // In Production, rather than the relaxed policy that the Vite dev server needs.
    [Fact]
    public async Task SignInPage_CarriesARestrictiveContentSecurityPolicy()
    {
        using var client = identity.CreateHttpClient();

        using var response = await client.GetAsync("/sign-in", CancellationToken);

        var policy = Assert.Single(response.Headers.GetValues("Content-Security-Policy"));
        Assert.Contains("script-src 'self';", policy);
        Assert.DoesNotContain("unsafe-inline", policy);
    }

    [Fact]
    public async Task Processes_RunAsANonRootUser()
    {
        var users = await identity.ProcessUsersAsync(CancellationToken);

        Assert.NotEmpty(users);
        Assert.DoesNotContain(users, user => user is "root" or "0");
    }

    [Fact]
    public async Task Response_CarriesRestrictiveSecurityHeaders()
    {
        using var client = identity.CreateHttpClient();

        using var response = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(
            "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            Assert.Single(response.Headers.GetValues("Content-Security-Policy"))
        );
        Assert.Equal("DENY", Assert.Single(response.Headers.GetValues("X-Frame-Options")));
        Assert.Equal(
            "nosniff",
            Assert.Single(response.Headers.GetValues("X-Content-Type-Options"))
        );
    }

    // The image sets no environment, so ASP.NET Core runs it as Production, which sends
    // HSTS.
    [Fact]
    public async Task Response_OutsideDevelopment_SendsStrictTransportSecurity()
    {
        using var client = identity.CreateHttpClient();

        using var response = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal(
            "max-age=31536000; includeSubDomains",
            Assert.Single(response.Headers.GetValues("Strict-Transport-Security"))
        );
    }

    // Outside Development, there are no development certificates to fall back on, and
    // no default SMTP server or URL anywhere.
    [Theory]
    [InlineData("OidcCertificates__Signing")]
    [InlineData("OidcCertificates__Encryption")]
    [InlineData("Email__SmtpHost")]
    [InlineData("SignIn__PublicUrl")]
    public async Task MissingSetting_ExitsNonzero_NamingIt(string missing)
    {
        var result = await identity.RunToExitAsync(
            IdentityContainerFixture.RequiredSettings.Where(setting =>
                !setting.StartsWith(missing + "=", StringComparison.Ordinal)
            ),
            CancellationToken
        );

        Assert.NotEqual(0, result.ExitCode);
        Assert.Contains(missing, result.Output, StringComparison.Ordinal);
    }

    [GeneratedRegex("""(?:src|href)="(/assets/[^"]+)"[^>]*>""")]
    private static partial Regex AssetReference();
}
