using B2cStarter.HostTesting;
using Microsoft.AspNetCore.Hosting;

namespace B2cStarter.WebClient.Tests;

/// <summary>
/// Hosts the BFF in memory, as it runs outside Development, with a
/// <see cref="StandInSpaBuild"/> as its web root, so that these tests needn't build the
/// SPA. A test that needs other settings derives a factory from it with
/// <c>WithWebHostBuilder</c>.
/// </summary>
public sealed class SpaBuildFactory : HostFactory<Program>
{
    /// <summary>A valid URL that nothing listens on, for a test that needs no API.</summary>
    public const string UnreachableApiUrl = "http://127.0.0.1:9";

    private readonly StandInSpaBuild _spaBuild = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder
            .UseEnvironment("Production")
            .UseSetting("OTEL_SERVICE_NAME", "web-client-tests")
            .UseSetting("Api:Url", UnreachableApiUrl)
            .UseSetting("Oidc:Authority", StandInIdentityProvider.Authority)
            .UseSetting("Oidc:ClientId", StandInIdentityProvider.ClientId)
            .UseSetting("Oidc:ClientSecret", StandInIdentityProvider.ClientSecret)
            .UseWebRoot(_spaBuild.WebRoot);

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        _spaBuild.Dispose();
    }
}
