using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Hosting;

namespace B2cStarter.WebClient.Tests;

/// <summary>
/// What the BFF does in Development: forward to the Vite dev server, here a small
/// stand-in on a real port, since the BFF forwards over a real connection.
/// </summary>
public sealed class ViteDevServerTests : IAsyncLifetime
{
    private const string StandInBody = "from the Vite dev server";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    private WebApplication? _viteDevServer;
    private WebApplicationFactory<Program>? _factory;

    private WebApplicationFactory<Program> Factory =>
        _factory ?? throw new InvalidOperationException("The factory hasn't been created.");

    public async ValueTask InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        _viteDevServer = builder.Build();
        _viteDevServer.MapGet("/{**path}", () => StandInBody);
        await _viteDevServer.StartAsync(CancellationToken);

        var url = _viteDevServer.Urls.Single();

        _factory = new WebApplicationFactory<Program>().WithWebHostBuilder(host =>
            host.UseEnvironment(Environments.Development)
                .UseSetting("OTEL_SERVICE_NAME", "web-client-tests")
                .UseSetting("Api:Url", SpaBuildFactory.UnreachableApiUrl)
                .UseSetting("ViteDevServer:Url", url)
        );
    }

    [Theory]
    [InlineData("/")]
    [InlineData("/src/main.tsx")]
    [InlineData("/@vite/client")]
    [InlineData("/items/a.canonical-id")]
    public async Task Path_IsForwarded(string path)
    {
        using var client = Factory.CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(StandInBody, await response.Content.ReadAsStringAsync(CancellationToken));
    }

    // Nothing listens at the API's URL here, so this is the API's path, not the dev server's.
    [Fact]
    public async Task ApiCall_IsNotForwardedToTheDevServer()
    {
        using var client = Factory.CreateClient();

        using var response = await client.GetAsync("/api/internal/greeting", CancellationToken);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
    }

    [Fact]
    public async Task HealthEndpoints_AreNotForwarded()
    {
        using var client = Factory.CreateClient();

        using var response = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    // What the dev server's React Refresh preamble and injected styles need, and what
    // `dotnet watch`'s page refresh connects to.
    [Fact]
    public async Task Response_RelaxesTheContentSecurityPolicyOnlyAsViteNeeds()
    {
        using var client = Factory.CreateClient();

        using var response = await client.GetAsync("/", CancellationToken);

        var policy = Assert.Single(response.Headers.GetValues("Content-Security-Policy"));
        Assert.Contains("default-src 'none'", policy);
        Assert.Contains("script-src 'self' 'unsafe-inline'", policy);
        Assert.Contains("style-src 'self' 'unsafe-inline'", policy);
        Assert.Contains("connect-src 'self' ws://localhost:* wss://localhost:*;", policy);
        Assert.Contains("frame-ancestors 'none'", policy);
        Assert.DoesNotContain("unsafe-eval", policy);
    }

    [Fact]
    public async Task Failure_ToReachTheDevServer_GetsAProblem()
    {
        await StopViteDevServerAsync();
        using var client = Factory.CreateClient();

        using var response = await client.GetAsync("/", CancellationToken);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public void MissingUrl_StopsTheHost()
    {
        using var host = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder
                .UseEnvironment(Environments.Development)
                .UseSetting("OTEL_SERVICE_NAME", "web-client-tests")
                .UseSetting("Api:Url", SpaBuildFactory.UnreachableApiUrl)
                .UseSetting("ViteDevServer:Url", "")
        );

        var exception = Assert.ThrowsAny<Exception>(() => host.CreateClient());

        Assert.Contains("ViteDevServer__Url", exception.Message);
    }

    public async ValueTask DisposeAsync()
    {
        _factory?.Dispose();
        await StopViteDevServerAsync();
    }

    private async Task StopViteDevServerAsync()
    {
        if (_viteDevServer is not null)
        {
            await _viteDevServer.DisposeAsync();
            _viteDevServer = null;
        }
    }
}
