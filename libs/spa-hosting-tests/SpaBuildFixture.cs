using B2cStarter.HostTesting;

namespace B2cStarter.SpaHosting.Tests;

/// <summary>
/// A <see cref="SpaHost"/> as it runs outside Development, with a
/// <see cref="StandInSpaBuild"/> as its web root, so that these tests needn't build a SPA.
/// </summary>
public sealed class SpaBuildFixture : IAsyncLifetime
{
    private readonly StandInSpaBuild _spaBuild = new();
    private SpaHost? _host;

    public async ValueTask InitializeAsync() =>
        _host = await SpaHost.StartAsync(
            "Production",
            new Dictionary<string, string?>(),
            _spaBuild.WebRoot
        );

    public HttpClient CreateClient() =>
        (_host ?? throw new InvalidOperationException("The host hasn't started.")).CreateClient();

    public async ValueTask DisposeAsync()
    {
        if (_host is not null)
        {
            await _host.DisposeAsync();
        }

        _spaBuild.Dispose();
    }
}
