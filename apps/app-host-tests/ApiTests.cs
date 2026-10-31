using System.Net;

namespace B2cStarterRepo.AppHost.Tests;

/// <summary>
/// The API, as the AppHost runs it beside the other hosts.
/// </summary>
public sealed class ApiTests(AppHostFixture appHost) : IClassFixture<AppHostFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Health_ReportsHealthy()
    {
        using var client = await appHost.CreateHttpClientAsync("api", CancellationToken);

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }
}
