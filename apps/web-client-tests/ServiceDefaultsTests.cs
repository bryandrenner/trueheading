using System.Net;

namespace B2cStarter.WebClient.Tests;

/// <summary>
/// That the BFF uses the service defaults, whose own behavior the library's tests cover.
/// </summary>
public sealed class ServiceDefaultsTests(SpaBuildFactory factory) : IClassFixture<SpaBuildFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // Nothing listens at the API's URL here, so it isn't among the health checks either.
    [Theory]
    [InlineData("/alive")]
    [InlineData("/health")]
    public async Task HealthEndpoint_ReportsHealthy_WithSecurityHeaders(string path)
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
        Assert.True(response.Headers.Contains("Content-Security-Policy"));
    }
}
