using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Options;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// What the identity host gets from the service defaults, and its own settings, which
/// stop it at startup if they're missing.
/// </summary>
public sealed class ServiceDefaultsTests(IdentityFactory factory) : IClassFixture<IdentityFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Alive_WithTheDatabaseUnreachable_ReportsHealthy()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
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

    [Theory]
    [InlineData("/alive")]
    [InlineData("/.well-known/openid-configuration")]
    [InlineData("/no-such-route")]
    public async Task EveryResponse_CarriesRestrictiveSecurityHeaders(string path)
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(
            "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            Header(response, "Content-Security-Policy")
        );
        Assert.Equal("nosniff", Header(response, "X-Content-Type-Options"));
        Assert.Equal("DENY", Header(response, "X-Frame-Options"));
        Assert.Equal("no-referrer", Header(response, "Referrer-Policy"));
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

    [Fact]
    public void MissingServiceName_FailsStartup_NamingTheOption()
    {
        using var unnamedFactory = factory.WithWebHostBuilder(builder =>
            builder.UseSetting("OTEL_SERVICE_NAME", "")
        );

        var error = Assert.Throws<OptionsValidationException>(() => unnamedFactory.CreateClient());

        Assert.Contains("OTEL_SERVICE_NAME", error.Message, StringComparison.Ordinal);
    }

    private static string? Header(HttpResponseMessage response, string name) =>
        response.Headers.TryGetValues(name, out var values)
        || response.Content.Headers.TryGetValues(name, out values)
            ? string.Join(", ", values)
            : null;
}
