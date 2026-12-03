using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Hosting;

namespace B2cStarter.SpaHosting.Tests;

/// <summary>
/// What a host does in Development: forward to the Vite dev server, here a small
/// stand-in on a real port, since the host forwards over a real connection.
/// </summary>
public sealed class ViteDevServerTests : IAsyncLifetime
{
    private const string StandInBody = "from the Vite dev server";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    private WebApplication? _viteDevServer;
    private SpaHost? _host;

    private SpaHost Host =>
        _host ?? throw new InvalidOperationException("The host hasn't started.");

    public async ValueTask InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        _viteDevServer = builder.Build();
        _viteDevServer.MapGet("/{**path}", () => StandInBody);
        await _viteDevServer.StartAsync(CancellationToken);

        _host = await StartHostAsync(viteDevServerUrl: _viteDevServer.Urls.Single());
    }

    [Theory]
    [InlineData("/")]
    [InlineData("/src/main.tsx")]
    [InlineData("/@vite/client")]
    [InlineData("/items/a.canonical-id")]
    [InlineData("/items/~/new")]
    public async Task Path_IsForwarded(string path)
    {
        using var client = Host.CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(StandInBody, await response.Content.ReadAsStringAsync(CancellationToken));
    }

    [Fact]
    public async Task HostsOwnEndpoint_IsNotForwarded()
    {
        using var client = Host.CreateClient();

        using var response = await client.GetAsync(SpaHost.OwnEndpointPath, CancellationToken);

        Assert.Equal(
            SpaHost.OwnEndpointBody,
            await response.Content.ReadAsStringAsync(CancellationToken)
        );
    }

    // Only what comes from the dev server is a page, which needs the relaxed policy.
    [Theory]
    [InlineData(SpaHost.OwnEndpointPath)]
    [InlineData("/alive")]
    public async Task HostsOwnEndpoint_KeepsTheRestrictiveContentSecurityPolicy(string path)
    {
        using var client = Host.CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(
            "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            Assert.Single(response.Headers.GetValues("Content-Security-Policy"))
        );
    }

    [Fact]
    public async Task HealthEndpoints_AreNotForwarded()
    {
        using var client = Host.CreateClient();

        using var response = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    // What the dev server's React Refresh preamble and injected styles need, and what
    // `dotnet watch`'s page refresh connects to.
    [Fact]
    public async Task Response_RelaxesTheContentSecurityPolicyOnlyAsViteNeeds()
    {
        using var client = Host.CreateClient();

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
        using var client = Host.CreateClient();

        using var response = await client.GetAsync("/", CancellationToken);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal(
            "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            Assert.Single(response.Headers.GetValues("Content-Security-Policy"))
        );
    }

    [Fact]
    public async Task MissingUrl_StopsTheHost()
    {
        var exception = await Assert.ThrowsAnyAsync<Exception>(async () =>
            await StartHostAsync(viteDevServerUrl: "")
        );

        Assert.Contains("ViteDevServer__Url", exception.Message);
    }

    public async ValueTask DisposeAsync()
    {
        if (_host is not null)
        {
            await _host.DisposeAsync();
        }

        await StopViteDevServerAsync();
    }

    private static Task<SpaHost> StartHostAsync(string viteDevServerUrl) =>
        SpaHost.StartAsync(
            Environments.Development,
            new Dictionary<string, string?> { ["ViteDevServer:Url"] = viteDevServerUrl }
        );

    private async Task StopViteDevServerAsync()
    {
        if (_viteDevServer is not null)
        {
            await _viteDevServer.DisposeAsync();
            _viteDevServer = null;
        }
    }
}
