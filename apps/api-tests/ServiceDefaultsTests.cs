using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Options;

namespace B2cStarter.Api.Tests;

/// <summary>
/// That the API uses the service defaults, whose own behavior the library's tests cover,
/// with its database among its health checks and its required settings.
/// </summary>
public sealed class ServiceDefaultsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Alive_WithTheDatabaseUnreachable_ReportsHealthy_WithSecurityHeaders()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
        Assert.True(response.Headers.Contains("Content-Security-Policy"));
    }

    [Fact]
    public async Task Health_WithTheDatabaseUnreachable_ReportsUnhealthy()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("Unhealthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    [Fact]
    public void MissingConnectionString_FailsStartup_NamingTheSetting()
    {
        using var unconnectedFactory = factory.WithWebHostBuilder(builder =>
            builder.UseSetting("ConnectionStrings:database", "")
        );

        var error = Assert.Throws<OptionsValidationException>(() =>
            unconnectedFactory.CreateClient()
        );

        Assert.Contains("ConnectionStrings__database", error.Message, StringComparison.Ordinal);
    }
}
