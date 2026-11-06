using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace B2cStarter.AppHost.Tests;

/// <summary>
/// The identity host, as the AppHost runs it beside the other hosts, against the
/// identity database that the DB migrator created, and in front of its sign-in UI's
/// Vite dev server.
/// </summary>
public sealed class IdentityTests(AppHostFixture appHost) : IClassFixture<AppHostFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Health_ReportsHealthy()
    {
        using var client = await appHost.CreateHttpClientAsync("identity", CancellationToken);

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    [Fact]
    public async Task Discovery_NamesItsOwnEndpoints()
    {
        using var client = await appHost.CreateHttpClientAsync("identity", CancellationToken);

        var discovery = await client.GetFromJsonAsync<JsonElement>(
            "/.well-known/openid-configuration",
            CancellationToken
        );

        Assert.Equal(
            new Uri(client.BaseAddress!, "/connect/token"),
            new Uri(discovery.GetProperty("token_endpoint").GetString()!)
        );
    }

    // Vite's client is what makes hot reloading work, and it adds it only to a page
    // that came from the dev server.
    [Fact]
    public async Task SignIn_GetsThePageFromTheViteDevServer()
    {
        using var client = await appHost.CreateHttpClientAsync("identity", CancellationToken);

        using var response = await client.GetAsync("/sign-in", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.Content.ReadAsStringAsync(CancellationToken);
        Assert.Contains("/@vite/client", page);
        Assert.Contains("/src/main.tsx", page);
        Assert.Contains(
            "default-src 'none'",
            Assert.Single(response.Headers.GetValues("Content-Security-Policy"))
        );
    }
}
