using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Options;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// That the identity host uses the service defaults, whose own behavior the library's
/// tests cover, with its database among its health checks and its required settings.
/// </summary>
public sealed class ServiceDefaultsTests(IdentityFactory factory) : IClassFixture<IdentityFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // OpenIddict answers discovery from the authentication middleware, so its response has
    // the headers only if the service defaults come first.
    [Theory]
    [InlineData("/alive")]
    [InlineData("/.well-known/openid-configuration")]
    public async Task Response_WithTheDatabaseUnreachable_CarriesSecurityHeaders(string path)
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(response.Headers.Contains("Content-Security-Policy"));
    }

    // So that its load balancer's health check covers the database it can't work without.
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
            builder.UseSetting("ConnectionStrings:identityDatabase", "")
        );

        var error = Assert.Throws<OptionsValidationException>(() =>
            unconnectedFactory.CreateClient()
        );

        Assert.Contains(
            "ConnectionStrings__identityDatabase",
            error.Message,
            StringComparison.Ordinal
        );
    }
}
