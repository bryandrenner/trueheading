using System.Diagnostics;
using System.Net;
using System.Text.Json;

namespace B2cStarter.AppHost.Tests;

/// <summary>
/// The web client, as the AppHost runs it: the BFF, in front of the Vite dev server and
/// the API.
/// </summary>
public sealed class WebClientTests(AppHostFixture appHost) : IClassFixture<AppHostFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Health_ReportsHealthy()
    {
        using var client = await appHost.CreateHttpClientAsync("web-client", CancellationToken);

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // What the SPA asks, to learn who's signed in, before it shows a route that needs it.
    [Fact]
    public async Task User_WhenSignedOut_IsUnauthorized()
    {
        using var client = await appHost.CreateHttpClientAsync("web-client", CancellationToken);

        using var response = await client.GetAsync("/bff/user", CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // Where the SPA sends a signed-out browser that opens a route that needs sign-in. The
    // identity host knows the BFF as a client, at the address the browser came to, so it
    // asks the browser to sign in, rather than refusing the request.
    [Fact]
    public async Task SignIn_WhenSignedOut_SendsTheBrowserToTheIdentityHost_ToSignIn()
    {
        using var webClient = await appHost.CreateBrowserAsync("web-client", CancellationToken);
        using var identity = await appHost.CreateBrowserAsync("identity", CancellationToken);

        using var signIn = await webClient.GetAsync("/bff/sign-in?returnUrl=/", CancellationToken);

        Assert.Equal(HttpStatusCode.Redirect, signIn.StatusCode);
        var authorization = signIn.Headers.Location!;
        Assert.Equal(
            new Uri(appHost.Endpoint("identity", "https"), "/connect/authorize"),
            new Uri(authorization.GetLeftPart(UriPartial.Path))
        );

        // At the identity host's `http` endpoint, whose certificate needn't be trusted.
        using var authorize = await identity.GetAsync(
            authorization.PathAndQuery,
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.Redirect, authorize.StatusCode);
        var askForEmail = new Uri(identity.BaseAddress!, authorize.Headers.Location!);
        Assert.Equal("/sign-in", askForEmail.AbsolutePath);
        Assert.StartsWith(
            "?ReturnUrl=/connect/authorize?",
            Uri.UnescapeDataString(askForEmail.Query),
            StringComparison.Ordinal
        );
    }

    // Vite's client is what makes hot reloading work, and it adds it only to a page
    // that came from the dev server.
    [Theory]
    [InlineData("/")]
    [InlineData("/no/such/route")]
    public async Task Route_GetsThePageFromTheViteDevServer(string path)
    {
        using var client = await appHost.CreateHttpClientAsync("web-client", CancellationToken);

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.Content.ReadAsStringAsync(CancellationToken);
        Assert.Contains("/@vite/client", page);
        Assert.Contains("/src/main.tsx", page);
    }

    [Fact]
    public async Task Page_CarriesTheBffsContentSecurityPolicy()
    {
        using var client = await appHost.CreateHttpClientAsync("web-client", CancellationToken);

        using var response = await client.GetAsync("/", CancellationToken);

        Assert.Contains(
            "default-src 'none'",
            Assert.Single(response.Headers.GetValues("Content-Security-Policy"))
        );
    }

    [Fact]
    public async Task ApiCall_GoesThroughTheBffToTheApi()
    {
        using var client = await appHost.CreateHttpClientAsync("web-client", CancellationToken);

        using var response = await client.GetAsync("/api/internal/greeting", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var greeting = await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(CancellationToken),
            cancellationToken: CancellationToken
        );
        Assert.Equal(
            JsonValueKind.String,
            greeting.RootElement.GetProperty("serverTime").ValueKind
        );
    }

    // The API's own problem, for an operation it doesn't have, names the trace that it
    // handled the call in, which is what the Aspire dashboard shows across both hosts.
    [Fact]
    public async Task ApiCall_IsOneTraceAcrossTheBffAndTheApi()
    {
        var traceId = ActivityTraceId.CreateRandom().ToHexString();
        var spanId = ActivitySpanId.CreateRandom().ToHexString();
        using var client = await appHost.CreateHttpClientAsync("web-client", CancellationToken);
        using var request = new HttpRequestMessage(
            HttpMethod.Get,
            "/api/internal/no-such-operation"
        );
        request.Headers.Add("traceparent", $"00-{traceId}-{spanId}-01");

        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        using var problem = await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(CancellationToken),
            cancellationToken: CancellationToken
        );
        Assert.Contains(traceId, problem.RootElement.GetProperty("traceId").GetString());
    }
}
