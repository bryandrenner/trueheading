using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace B2cStarter.WebClient.Tests;

/// <summary>
/// Hosts the BFF in memory, as it runs outside Development, with a small stand-in for
/// the SPA's production build as its web root, so that these tests needn't build it.
/// </summary>
public sealed class SpaBuildFactory : WebApplicationFactory<Program>
{
    public const string Document =
        "<!doctype html><html lang=\"en\"><head><title>Stand-in</title></head><body></body></html>";

    public const string HashedAssetPath = "/assets/index-abc123.js";

    /// <summary>A valid URL that nothing listens on, for a test that needs no API.</summary>
    public const string UnreachableApiUrl = "http://127.0.0.1:9";

    private readonly string _webRoot = Directory.CreateTempSubdirectory("spa-build-").FullName;

    public SpaBuildFactory()
    {
        File.WriteAllText(Path.Combine(_webRoot, "index.html"), Document);
        Directory.CreateDirectory(Path.Combine(_webRoot, "assets"));
        File.WriteAllText(
            Path.Combine(_webRoot, HashedAssetPath.TrimStart('/')),
            "console.log('stand-in')"
        );
        File.WriteAllText(Path.Combine(_webRoot, "favicon.svg"), "<svg></svg>");
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder
            .UseEnvironment("Production")
            .UseSetting("OTEL_SERVICE_NAME", "web-client-tests")
            .UseSetting("Api:Url", UnreachableApiUrl)
            .UseSetting("Oidc:Authority", StandInIdentityProvider.Authority)
            .UseSetting("Oidc:ClientId", StandInIdentityProvider.ClientId)
            .UseSetting("Oidc:ClientSecret", StandInIdentityProvider.ClientSecret)
            .UseWebRoot(_webRoot);

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        Directory.Delete(_webRoot, recursive: true);
    }
}
