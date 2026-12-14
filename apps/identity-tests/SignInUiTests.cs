using System.Net;
using B2cStarter.HostTesting;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Hosting;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// That the identity host serves its sign-in UI, whose own behavior the SPA hosting
/// library's tests cover, and keeps its OIDC endpoints apart from it. In Development, a
/// small stand-in on a real port takes the Vite dev server's place.
/// </summary>
public sealed class SignInUiTests(IdentityFactory factory)
    : IClassFixture<IdentityFactory>,
        IAsyncLifetime
{
    private const string ViteDevServerBody = "from the Vite dev server";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    private WebApplication? _viteDevServer;

    public async ValueTask InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        _viteDevServer = builder.Build();
        _viteDevServer.MapGet("/{**path}", () => ViteDevServerBody);
        await _viteDevServer.StartAsync(CancellationToken);
    }

    [Theory]
    [InlineData("/sign-in?ReturnUrl=%2Fconnect%2Fauthorize")]
    [InlineData("/change-email?ReturnUrl=%2Fconnect%2Fauthorize")]
    [InlineData("/change-email/link")]
    public async Task InDevelopment_UiPage_IsForwardedToTheViteDevServer(string path)
    {
        using var host = InDevelopment();
        using var client = host.CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(
            ViteDevServerBody,
            await response.Content.ReadAsStringAsync(CancellationToken)
        );
    }

    [Theory]
    [InlineData("/.well-known/openid-configuration")]
    [InlineData("/connect/authorize")]
    public async Task InDevelopment_OidcEndpoint_IsNotForwardedToTheViteDevServer(string path)
    {
        using var host = InDevelopment();
        using var client = host.CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.NotEqual(
            ViteDevServerBody,
            await response.Content.ReadAsStringAsync(CancellationToken)
        );
    }

    // In Production, rather than the relaxed policy that the Vite dev server needs.
    [Fact]
    public async Task OutsideDevelopment_SignIn_GetsTheBuildsPage_WithARestrictivePolicy()
    {
        using var host = InProduction();
        using var client = host.CreateClient(
            new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") }
        );

        using var response = await client.GetAsync("/sign-in", CancellationToken);

        Assert.Contains(
            $"<title>{StandInSpaBuild.Title}</title>",
            await response.Content.ReadAsStringAsync(CancellationToken)
        );
        var policy = Assert.Single(response.Headers.GetValues("Content-Security-Policy"));
        Assert.Contains("script-src 'self';", policy);
        Assert.DoesNotContain("unsafe-inline", policy);
    }

    public async ValueTask DisposeAsync()
    {
        if (_viteDevServer is not null)
        {
            await _viteDevServer.DisposeAsync();
        }
    }

    private WebApplicationFactory<Program> InDevelopment() =>
        factory.WithWebHostBuilder(builder =>
            builder
                .UseEnvironment(Environments.Development)
                .UseSetting("ViteDevServer:Url", _viteDevServer!.Urls.Single())
        );

    private WebApplicationFactory<Program> InProduction() =>
        factory.WithWebHostBuilder(builder =>
            builder
                .UseEnvironment(Environments.Production)
                .UseSetting("OidcCertificates:Signing", TestCertificates.NewBase64Pkcs12("signing"))
                .UseSetting(
                    "OidcCertificates:Encryption",
                    TestCertificates.NewBase64Pkcs12("encryption")
                )
        );
}
