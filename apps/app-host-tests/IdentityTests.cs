using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace B2cStarter.AppHost.Tests;

/// <summary>
/// The identity host, as the AppHost runs it beside the other hosts, against the
/// identity database that the DB migrator created.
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
}
