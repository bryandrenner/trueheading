using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;

namespace B2cStarter.WebClient.Tests;

/// <summary>
/// What the BFF does with the SPA's calls: forward them to the API, here a small stand-in
/// on a real port, since the BFF forwards over a real connection, unless they change state
/// without a valid antiforgery token.
/// </summary>
public sealed class ApiForwarderTests : IAsyncLifetime
{
    private const string AntiforgeryHeader = "X-XSRF-TOKEN";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    private readonly SpaBuildFactory _spaBuild = new();
    private readonly List<ForwardedCall> _forwardedCalls = [];

    private WebApplication? _api;
    private WebApplicationFactory<Program>? _factory;

    private WebApplicationFactory<Program> Factory =>
        _factory ?? throw new InvalidOperationException("The factory hasn't been created.");

    public async ValueTask InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        _api = builder.Build();
        _api.Map(
            "/internal/{**path}",
            (HttpRequest request) =>
            {
                _forwardedCalls.Add(
                    new ForwardedCall(
                        request.Method,
                        $"{request.Path}{request.QueryString}",
                        request.Headers.Cookie.ToString(),
                        request.Headers.TraceParent.ToString()
                    )
                );
                return TypedResults.Ok(new { from = "the API" });
            }
        );
        await _api.StartAsync(CancellationToken);

        var url = _api.Urls.Single();
        _factory = _spaBuild.WithWebHostBuilder(host => host.UseSetting("Api:Url", url));
    }

    [Fact]
    public async Task Call_IsForwardedOnTheApisOwnPath_AndGetsItsResponse()
    {
        using var client = CreateClient();

        using var response = await client.GetAsync(
            "/api/internal/greeting?part=morning",
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(
            """{"from":"the API"}""",
            await response.Content.ReadAsStringAsync(CancellationToken)
        );
        Assert.Equal(
            "/internal/greeting?part=morning",
            Assert.Single(_forwardedCalls).PathAndQuery
        );
    }

    // Only the operations that the SPA's client knows reach the API.
    [Theory]
    [InlineData("/api/health")]
    [InlineData("/api/alive")]
    public async Task PathOutsideTheOperations_IsNotForwarded(string path)
    {
        using var client = CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Empty(_forwardedCalls);
    }

    [Fact]
    public async Task Call_DoesNotCarryTheBrowsersCookiesToTheApi()
    {
        using var client = CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/internal/greeting");
        request.Headers.Add("Cookie", "session=secret");

        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("", Assert.Single(_forwardedCalls).Cookie);
    }

    // What makes the BFF and the API one trace in the Aspire dashboard.
    [Fact]
    public async Task Call_ContinuesTheTraceToTheApi()
    {
        var traceId = ActivityTraceId.CreateRandom().ToHexString();
        var spanId = ActivitySpanId.CreateRandom().ToHexString();
        using var client = CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/internal/greeting");
        request.Headers.Add("traceparent", $"00-{traceId}-{spanId}-01");

        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Contains(traceId, Assert.Single(_forwardedCalls).TraceParent);
    }

    [Theory]
    [InlineData("POST")]
    [InlineData("PUT")]
    [InlineData("PATCH")]
    [InlineData("DELETE")]
    public async Task CallThatChangesState_WithoutAToken_IsRejected_AndNotForwarded(string method)
    {
        using var client = CreateClient();
        using var request = new HttpRequestMessage(new HttpMethod(method), "/api/internal/items");

        using var response = await client.SendAsync(request, CancellationToken);

        await AssertIsRejectedAsync(response);
        Assert.Empty(_forwardedCalls);
    }

    [Fact]
    public async Task CallThatChangesState_WithAWrongToken_IsRejected_AndNotForwarded()
    {
        using var client = CreateClient();
        await GetTokenAsync(client);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/internal/items");
        request.Headers.Add(AntiforgeryHeader, "not-the-token");

        using var response = await client.SendAsync(request, CancellationToken);

        await AssertIsRejectedAsync(response);
        Assert.Empty(_forwardedCalls);
    }

    // The token alone is what another site could get, if it could read a response at all.
    [Fact]
    public async Task CallThatChangesState_WithATokenButNotItsCookie_IsRejected_AndNotForwarded()
    {
        using var tokenClient = CreateClient();
        var token = await GetTokenAsync(tokenClient);
        using var client = CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/internal/items");
        request.Headers.Add(AntiforgeryHeader, token);

        using var response = await client.SendAsync(request, CancellationToken);

        await AssertIsRejectedAsync(response);
        Assert.Empty(_forwardedCalls);
    }

    [Fact]
    public async Task CallThatChangesState_WithAValidToken_IsForwarded_WithItsBody()
    {
        using var client = CreateClient();
        var token = await GetTokenAsync(client);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/internal/items")
        {
            Content = JsonContent.Create(new { name = "An item" }),
        };
        request.Headers.Add(AntiforgeryHeader, token);

        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("POST", Assert.Single(_forwardedCalls).Method);
    }

    // The header and the form's field are alternatives only for a form that's read here,
    // and reading it would leave nothing to forward.
    [Fact]
    public async Task CallThatChangesState_WithTheTokenOnlyInAForm_IsRejected()
    {
        using var client = CreateClient();
        var token = await GetTokenAsync(client);
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/internal/items")
        {
            Content = new FormUrlEncodedContent(
                new Dictionary<string, string> { ["__RequestVerificationToken"] = token }
            ),
        };

        using var response = await client.SendAsync(request, CancellationToken);

        await AssertIsRejectedAsync(response);
    }

    [Fact]
    public async Task Token_KeepsItsCookieFromScripts_AndFromOtherSites()
    {
        using var client = CreateClient();

        using var response = await client.GetAsync("/bff/antiforgery-token", CancellationToken);

        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie")).ToLowerInvariant();
        Assert.Contains("httponly", cookie);
        Assert.Contains("secure", cookie);
        Assert.Contains("samesite=strict", cookie);
    }

    [Fact]
    public async Task Token_KeepsTheRestrictiveHeaders()
    {
        using var client = CreateClient();

        using var response = await client.GetAsync("/bff/antiforgery-token", CancellationToken);

        Assert.Equal("DENY", Assert.Single(response.Headers.GetValues("X-Frame-Options")));
        Assert.Contains("no-store", response.Headers.CacheControl?.ToString());
    }

    [Fact]
    public async Task Failure_ToReachTheApi_GetsAProblem()
    {
        await StopApiAsync();
        using var client = CreateClient();

        using var response = await client.GetAsync("/api/internal/greeting", CancellationToken);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public void MissingApiUrl_StopsTheHost()
    {
        using var host = _spaBuild.WithWebHostBuilder(builder => builder.UseSetting("Api:Url", ""));

        var exception = Assert.ThrowsAny<Exception>(() => host.CreateClient());

        Assert.Contains("Api__Url", exception.Message);
    }

    public async ValueTask DisposeAsync()
    {
        // Which also disposes the factories made from it.
        await _spaBuild.DisposeAsync();
        await StopApiAsync();
    }

    // Over HTTPS, since outside Development the antiforgery cookie is `Secure`. So that the
    // client keeps it, and the BFF accepts it.
    private HttpClient CreateClient() =>
        Factory.CreateClient(
            new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") }
        );

    private static async Task<string> GetTokenAsync(HttpClient client)
    {
        using var response = await client.GetAsync("/bff/antiforgery-token", CancellationToken);
        response.EnsureSuccessStatusCode();
        using var body = await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(CancellationToken),
            cancellationToken: CancellationToken
        );

        return body.RootElement.GetProperty("requestToken").GetString()
            ?? throw new InvalidOperationException("The response has no token.");
    }

    private static async Task AssertIsRejectedAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var problem = await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(CancellationToken),
            cancellationToken: CancellationToken
        );
        Assert.Equal(
            "invalidAntiforgeryToken",
            problem.RootElement.GetProperty("code").GetString()
        );
        Assert.False(
            string.IsNullOrWhiteSpace(problem.RootElement.GetProperty("traceId").GetString())
        );
    }

    private async Task StopApiAsync()
    {
        if (_api is not null)
        {
            await _api.DisposeAsync();
            _api = null;
        }
    }

    private sealed record ForwardedCall(
        string Method,
        string PathAndQuery,
        string Cookie,
        string TraceParent
    );
}
