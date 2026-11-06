using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;

namespace B2cStarter.SpaHosting.Tests;

/// <summary>
/// A host that serves a SPA as the web client's BFF and the identity host do: on the
/// service defaults, with an endpoint of its own, and the SPA last. It runs in memory.
/// </summary>
internal sealed class SpaHost(WebApplication app) : IAsyncDisposable
{
    public const string OwnEndpointPath = "/bff/own";
    public const string OwnEndpointBody = "from the host itself";

    /// <exception cref="Exception">The host refused to start, such as for a missing setting.</exception>
    public static async Task<SpaHost> StartAsync(
        string environmentName,
        IReadOnlyDictionary<string, string?> settings,
        string? webRoot = null
    )
    {
        var builder = WebApplication.CreateBuilder(
            new WebApplicationOptions { EnvironmentName = environmentName, WebRootPath = webRoot }
        );
        builder.WebHost.UseTestServer();
        builder.Configuration.AddInMemoryCollection(
            new Dictionary<string, string?> { ["OTEL_SERVICE_NAME"] = "spa-hosting-tests" }
        );
        builder.Configuration.AddInMemoryCollection(settings);
        builder.AddServiceDefaults();
        builder.AddSpaHosting();

        var app = builder.Build();
        try
        {
            app.UseServiceDefaults();
            app.MapGet(OwnEndpointPath, () => OwnEndpointBody);
            app.MapSpa();
            await app.StartAsync(TestContext.Current.CancellationToken);
        }
        catch
        {
            await app.DisposeAsync();
            throw;
        }

        return new SpaHost(app);
    }

    public HttpClient CreateClient() => app.GetTestClient();

    public ValueTask DisposeAsync() => app.DisposeAsync();
}
