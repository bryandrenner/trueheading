using System.Net;
using System.Text.RegularExpressions;

namespace B2cStarter.WebClient.Image.Tests;

/// <summary>
/// The web client's image, run as the platform runs it: that it holds the SPA's real
/// production build. How the BFF serves a build is covered by the component tests, in
/// <c>apps/web-client-tests</c>.
/// </summary>
public sealed partial class WebClientImageTests(WebClientContainerFixture webClient)
    : IClassFixture<WebClientContainerFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("/")]
    [InlineData("/no/such/route")]
    public async Task Route_GetsTheSpa(string path)
    {
        using var client = webClient.CreateHttpClient();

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
        using var client = webClient.CreateHttpClient();
        var document = await client.GetStringAsync("/", CancellationToken);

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
        using var client = webClient.CreateHttpClient();
        var document = await client.GetStringAsync("/", CancellationToken);
        Assert.Contains($"\"{path}\"", document);

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(mediaType, response.Content.Headers.ContentType?.MediaType);
    }

    // In Production, rather than the relaxed policy that the Vite dev server needs.
    [Fact]
    public async Task Document_CarriesARestrictiveContentSecurityPolicy()
    {
        using var client = webClient.CreateHttpClient();

        using var response = await client.GetAsync("/", CancellationToken);

        var policy = Assert.Single(response.Headers.GetValues("Content-Security-Policy"));
        Assert.Contains("script-src 'self';", policy);
        Assert.DoesNotContain("unsafe-inline", policy);
    }

    [Fact]
    public async Task Processes_RunAsANonRootUser()
    {
        var users = await webClient.ProcessUsersAsync(CancellationToken);

        Assert.NotEmpty(users);
        Assert.DoesNotContain(users, user => user is "root" or "0");
    }

    // The image sets no environment, so ASP.NET Core runs it as Production, which sends
    // HSTS.
    [Fact]
    public async Task Response_OutsideDevelopment_SendsStrictTransportSecurity()
    {
        using var client = webClient.CreateHttpClient();

        using var response = await client.GetAsync("/", CancellationToken);

        Assert.Equal(
            "max-age=31536000; includeSubDomains",
            Assert.Single(response.Headers.GetValues("Strict-Transport-Security"))
        );
    }

    [GeneratedRegex("""(?:src|href)="(/assets/[^"]+)"[^>]*>""")]
    private static partial Regex AssetReference();
}
