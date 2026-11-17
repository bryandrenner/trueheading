using System.Net;
using B2cStarter.HostTesting;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Hosting;

namespace B2cStarter.WebClient.Tests;

/// <summary>
/// That the BFF serves its SPA, whose own behavior the SPA hosting library's tests cover,
/// and keeps the API's paths apart from it.
/// </summary>
public sealed class SpaHostingTests : IAsyncLifetime
{
    private const string ViteDevServerBody = "from the Vite dev server";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    private readonly SpaBuildFactory _spaBuild = new();
    private WebApplication? _viteDevServer;

    public async ValueTask InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        _viteDevServer = builder.Build();
        _viteDevServer.MapGet("/{**path}", () => ViteDevServerBody);
        await _viteDevServer.StartAsync(CancellationToken);
    }

    [Fact]
    public async Task OutsideDevelopment_Route_GetsTheSpasDocument()
    {
        using var client = _spaBuild.CreateClient();

        using var response = await client.GetAsync("/items/new", CancellationToken);

        Assert.Contains(
            "<title>Stand-in</title>",
            await response.Content.ReadAsStringAsync(CancellationToken)
        );
    }

    [Fact]
    public async Task InDevelopment_Route_IsForwardedToTheViteDevServer()
    {
        using var host = InDevelopment();
        using var client = host.CreateClient();

        using var response = await client.GetAsync("/items/new", CancellationToken);

        Assert.Equal(
            ViteDevServerBody,
            await response.Content.ReadAsStringAsync(CancellationToken)
        );
    }

    // Nothing listens at the API's URL here, so this is the API's path, not the dev server's.
    [Fact]
    public async Task InDevelopment_ApiCall_IsNotForwardedToTheViteDevServer()
    {
        using var host = InDevelopment();
        using var client = host.CreateClient();

        using var response = await client.GetAsync("/api/internal/me", CancellationToken);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
    }

    public async ValueTask DisposeAsync()
    {
        await _spaBuild.DisposeAsync();
        if (_viteDevServer is not null)
        {
            await _viteDevServer.DisposeAsync();
        }
    }

    private WebApplicationFactory<Program> InDevelopment() =>
        new HostFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment(Environments.Development)
                .UseSetting("OTEL_SERVICE_NAME", "web-client-tests")
                .UseSetting("Api:Url", SpaBuildFactory.UnreachableApiUrl)
                .UseSetting("Oidc:Authority", StandInIdentityProvider.Authority)
                .UseSetting("Oidc:ClientId", StandInIdentityProvider.ClientId)
                .UseSetting("Oidc:ClientSecret", StandInIdentityProvider.ClientSecret)
                .UseSetting("ViteDevServer:Url", _viteDevServer!.Urls.Single())
        );
}
