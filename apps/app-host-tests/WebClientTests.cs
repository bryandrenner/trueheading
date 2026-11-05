using System.Net;

namespace B2cStarter.AppHost.Tests;

/// <summary>
/// The web client, as the AppHost runs it: the BFF, in front of the Vite dev server.
/// </summary>
public sealed class WebClientTests(AppHostFixture appHost) : IClassFixture<AppHostFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Health_ReportsHealthy()
    {
        using var client = await appHost.CreateHttpClientAsync("web-client", CancellationToken);

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // Vite's client is what makes hot reloading work, and it adds it only to a page
    // that came from the dev server.
    [Theory]
    [InlineData("/")]
    [InlineData("/no/such/route")]
    public async Task Route_GetsThePageFromTheViteDevServer(string path)
    {
        using var client = await appHost.CreateHttpClientAsync("web-client", CancellationToken);

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.Content.ReadAsStringAsync(CancellationToken);
        Assert.Contains("/@vite/client", page);
        Assert.Contains("/src/main.tsx", page);
    }

    [Fact]
    public async Task Page_CarriesTheBffsContentSecurityPolicy()
    {
        using var client = await appHost.CreateHttpClientAsync("web-client", CancellationToken);

        using var response = await client.GetAsync("/", CancellationToken);

        Assert.Contains(
            "default-src 'none'",
            Assert.Single(response.Headers.GetValues("Content-Security-Policy"))
        );
    }
}
