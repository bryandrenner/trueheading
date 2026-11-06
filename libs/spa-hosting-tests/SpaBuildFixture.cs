namespace B2cStarter.SpaHosting.Tests;

/// <summary>
/// A <see cref="SpaHost"/> as it runs outside Development, with a small stand-in for the
/// SPA's production build as its web root, so that these tests needn't build one.
/// </summary>
public sealed class SpaBuildFixture : IAsyncLifetime
{
    public const string Document =
        "<!doctype html><html lang=\"en\"><head><title>Stand-in</title></head><body></body></html>";

    public const string HashedAssetPath = "/assets/index-abc123.js";

    private readonly DirectoryInfo _webRoot = Directory.CreateTempSubdirectory("spa-build-");
    private SpaHost? _host;

    public async ValueTask InitializeAsync()
    {
        File.WriteAllText(Path.Combine(_webRoot.FullName, "index.html"), Document);
        Directory.CreateDirectory(Path.Combine(_webRoot.FullName, "assets"));
        File.WriteAllText(
            Path.Combine(_webRoot.FullName, HashedAssetPath.TrimStart('/')),
            "console.log('stand-in')"
        );
        File.WriteAllText(Path.Combine(_webRoot.FullName, "favicon.svg"), "<svg></svg>");

        _host = await SpaHost.StartAsync(
            "Production",
            new Dictionary<string, string?>(),
            _webRoot.FullName
        );
    }

    public HttpClient CreateClient() =>
        (_host ?? throw new InvalidOperationException("The host hasn't started.")).CreateClient();

    public async ValueTask DisposeAsync()
    {
        if (_host is not null)
        {
            await _host.DisposeAsync();
        }

        _webRoot.Delete(recursive: true);
    }
}
