using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;

namespace B2cStarter.WebClient.Tests;

/// <summary>
/// What the BFF does with the SPA's calls: forward them to the API, here a small stand-in
/// on a real port, since the BFF forwards over a real connection, as the signed-in user,
/// unless they change state without a valid antiforgery token.
/// </summary>
public sealed class ApiForwarderTests : IAsyncLifetime
{
    private const string AntiforgeryHeader = "X-XSRF-TOKEN";
    private const string Email = "someone@example.test";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    private readonly SpaBuildFactory _spaBuild = new();
    private readonly StandInIdentityProvider _identityProvider = new();
    private readonly List<ForwardedCall> _forwardedCalls = [];

    // Starts at the real time, which the BFF's token validation reads, until a test
    // advances it.
#pragma warning disable RS0030 // Only to start the fake clock where the real one is.
    private readonly FakeTimeProvider _clock = new(TimeProvider.System.GetUtcNow());
#pragma warning restore RS0030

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
            "{**path}",
            (HttpRequest request) =>
            {
                _forwardedCalls.Add(
                    new ForwardedCall(
                        request.Method,
                        $"{request.Path}{request.QueryString}",
                        request.Headers.Cookie.ToString(),
                        request.Headers.TraceParent.ToString(),
                        request.Headers.Authorization.ToString()
                    )
                );
                return TypedResults.Ok(new { from = "the API" });
            }
        );
        await _api.StartAsync(CancellationToken);

        var url = _api.Urls.Single();
        _factory = _spaBuild.WithWebHostBuilder(host =>
            host.UseSetting("Api:Url", url)
                .ConfigureTestServices(services =>
                {
                    services.Configure<OpenIdConnectOptions>(
                        OpenIdConnectDefaults.AuthenticationScheme,
                        options => options.BackchannelHttpHandler = _identityProvider
                    );
                    services.AddSingleton<TimeProvider>(_clock);
                })
        );
    }

    [Fact]
    public async Task Call_IsForwardedOnTheApisOwnPath_AndGetsItsResponse()
    {
        using var client = CreateClient();

        using var response = await client.GetAsync(
            "/api/internal/me?part=morning",
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(
            """{"from":"the API"}""",
            await response.Content.ReadAsStringAsync(CancellationToken)
        );
        Assert.Equal("/internal/me?part=morning", Assert.Single(_forwardedCalls).PathAndQuery);
    }

    // Any path, so that a new resource of the API needs no change to the BFF, and an unknown
    // path gets the API's own answer, rather than the SPA's page.
    [Theory]
    [InlineData("/api/business-items?canonicalId=widget-1", "/business-items?canonicalId=widget-1")]
    [InlineData(
        "/api/business-items/0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e1f",
        "/business-items/0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e1f"
    )]
    [InlineData("/api/a-new-resource/1", "/a-new-resource/1")]
    public async Task AnyPath_IsForwardedOnTheApisOwnPath(string path, string forwarded)
    {
        using var client = CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(forwarded, Assert.Single(_forwardedCalls).PathAndQuery);
    }

    // They're for what runs the API, such as its load balancer.
    [Theory]
    [InlineData("/api/health")]
    [InlineData("/api/alive")]
    public async Task HealthEndpoint_IsNotFound_AndNotForwarded(string path)
    {
        using var client = CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.Empty(_forwardedCalls);
    }

    [Fact]
    public async Task Call_DoesNotCarryTheBrowsersCookiesToTheApi()
    {
        using var client = CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/internal/me");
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
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/internal/me");
        request.Headers.Add("traceparent", $"00-{traceId}-{spanId}-01");

        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Contains(traceId, Assert.Single(_forwardedCalls).TraceParent);
    }

    [Fact]
    public async Task Call_WhenSignedIn_CarriesTheUsersAccessToken()
    {
        using var client = CreateClient();
        await _identityProvider.SignInAsync(client, Email);

        using var response = await client.GetAsync("/api/internal/me", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(
            $"Bearer {_identityProvider.AccessToken}",
            Assert.Single(_forwardedCalls).Authorization
        );
    }

    // The API decides whether a signed-out caller may call an operation.
    [Fact]
    public async Task Call_WhenSignedOut_CarriesNoAccessToken()
    {
        using var client = CreateClient();

        using var response = await client.GetAsync("/api/internal/me", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("", Assert.Single(_forwardedCalls).Authorization);
    }

    // So that the BFF lends its route to the API to no one but its own session's user.
    [Fact]
    public async Task Call_DoesNotCarryTheBrowsersOwnAuthorization()
    {
        using var signedOut = CreateClient();
        using var signedIn = CreateClient();
        await _identityProvider.SignInAsync(signedIn, Email);

        foreach (var client in new[] { signedOut, signedIn })
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, "/api/internal/me");
            request.Headers.Add("Authorization", "Bearer the-browsers-own");
            using var response = await client.SendAsync(request, CancellationToken);
        }

        Assert.Equal(
            ["", $"Bearer {_identityProvider.AccessToken}"],
            _forwardedCalls.Select(call => call.Authorization)
        );
    }

    [Fact]
    public async Task Call_WhileTheAccessTokenLasts_DoesNotRefreshIt()
    {
        using var client = CreateClient();
        await _identityProvider.SignInAsync(client, Email);
        var accessToken = _identityProvider.AccessToken;

        _clock.Advance(StandInIdentityProvider.AccessTokenLifetime - TimeSpan.FromMinutes(1));
        using var response = await client.GetAsync("/api/internal/me", CancellationToken);

        Assert.Equal(0, _identityProvider.Refreshes);
        Assert.Equal($"Bearer {accessToken}", Assert.Single(_forwardedCalls).Authorization);
    }

    // The new tokens go in the session's cookie, so the next call needn't refresh them.
    [Fact]
    public async Task Call_OnceTheAccessTokenHasExpired_RefreshesIt_AndCarriesTheNewOne()
    {
        using var client = CreateClient();
        await _identityProvider.SignInAsync(client, Email);
        var expired = _identityProvider.AccessToken;

        _clock.Advance(StandInIdentityProvider.AccessTokenLifetime);
        using var refreshing = await client.GetAsync("/api/internal/me", CancellationToken);
        using var next = await client.GetAsync("/api/internal/me", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, refreshing.StatusCode);
        Assert.Equal(1, _identityProvider.Refreshes);
        Assert.NotEqual(expired, _identityProvider.AccessToken);
        Assert.Equal(
            [$"Bearer {_identityProvider.AccessToken}", $"Bearer {_identityProvider.AccessToken}"],
            _forwardedCalls.Select(call => call.Authorization)
        );
    }

    [Fact]
    public async Task Call_OnceTheAccessTokenHasExpired_KeepsTheRefreshedTokensFromThePage()
    {
        using var client = CreateClient();
        await _identityProvider.SignInAsync(client, Email);

        _clock.Advance(StandInIdentityProvider.AccessTokenLifetime);
        using var response = await client.GetAsync("/api/internal/me", CancellationToken);

        var everything = string.Join(
            "\n",
            response
                .Headers.Concat(response.Content.Headers)
                .SelectMany(header => header.Value)
                .Append(await response.Content.ReadAsStringAsync(CancellationToken))
        );
        Assert.DoesNotContain(_identityProvider.AccessToken!, everything);
        Assert.DoesNotContain(_identityProvider.RefreshToken!, everything);
    }

    // As once the identity is deleted. The session can't call the API as the user again.
    [Fact]
    public async Task Call_WhenTheRefreshTokenIsRefused_EndsTheSession_AndCarriesNoAccessToken()
    {
        using var client = CreateClient();
        await _identityProvider.SignInAsync(client, Email);
        _identityProvider.RefusesRefreshTokens = true;

        _clock.Advance(StandInIdentityProvider.AccessTokenLifetime);
        using var response = await client.GetAsync("/api/internal/me", CancellationToken);

        Assert.Equal("", Assert.Single(_forwardedCalls).Authorization);
        using var user = await client.GetAsync("/bff/user", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, user.StatusCode);
    }

    // As once the user changed their email in another browser, so that this one shows the
    // new address too, without signing in again.
    [Fact]
    public async Task Call_OnceTheAccessTokenHasExpired_TakesTheEmailFromTheRefreshedIdToken()
    {
        using var client = CreateClient();
        await _identityProvider.SignInAsync(client, Email);
        _identityProvider.ChangeEmail("changed@example.test");

        _clock.Advance(StandInIdentityProvider.AccessTokenLifetime);
        using var response = await client.GetAsync("/api/internal/me", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(
            "changed@example.test",
            (await UserAsync(client)).GetProperty("email").GetString()
        );
    }

    // So that the identity host knows whose session it ends from the current ID token.
    [Fact]
    public async Task Call_OnceTheAccessTokenHasExpired_SignsOutWithTheRefreshedIdToken()
    {
        using var client = CreateClient();
        await _identityProvider.SignInAsync(client, Email);
        var first = _identityProvider.IdToken;

        _clock.Advance(StandInIdentityProvider.AccessTokenLifetime);
        using var response = await client.GetAsync("/api/internal/me", CancellationToken);
        var signOutUrl = (await UserAsync(client)).GetProperty("signOutUrl").GetString()!;
        using var signOut = await client.GetAsync(signOutUrl, CancellationToken);

        Assert.NotEqual(first, _identityProvider.IdToken);
        Assert.Equal(
            _identityProvider.IdToken,
            QueryHelpers.ParseQuery(signOut.Headers.Location!.Query)["id_token_hint"]
        );
    }

    // Forged, or for someone else, so the session can't trust who it says is signed in.
    [Theory]
    [InlineData(nameof(StandInIdentityProvider.SignsRefreshedIdTokensWithAnotherKey))]
    [InlineData(nameof(StandInIdentityProvider.IssuesRefreshedIdTokensForAnotherSubject))]
    public async Task Call_WhenTheRefreshedIdTokenIsntValid_EndsTheSession_AndCarriesNoAccessToken(
        string flaw
    )
    {
        using var client = CreateClient();
        await _identityProvider.SignInAsync(client, Email);
        _identityProvider.SignsRefreshedIdTokensWithAnotherKey =
            flaw == nameof(StandInIdentityProvider.SignsRefreshedIdTokensWithAnotherKey);
        _identityProvider.IssuesRefreshedIdTokensForAnotherSubject =
            flaw == nameof(StandInIdentityProvider.IssuesRefreshedIdTokensForAnotherSubject);

        _clock.Advance(StandInIdentityProvider.AccessTokenLifetime);
        using var response = await client.GetAsync("/api/internal/me", CancellationToken);

        Assert.Equal("", Assert.Single(_forwardedCalls).Authorization);
        using var user = await client.GetAsync("/bff/user", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, user.StatusCode);
    }

    // An outage isn't the user's doing, so the session survives it.
    [Fact]
    public async Task Call_WhenTheIdentityHostCantBeReachedToRefresh_GetsAProblem_AndKeepsTheSession()
    {
        using var client = CreateClient();
        await _identityProvider.SignInAsync(client, Email);
        _identityProvider.IsUnreachable = true;

        _clock.Advance(StandInIdentityProvider.AccessTokenLifetime);
        using var response = await client.GetAsync("/api/internal/me", CancellationToken);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.Empty(_forwardedCalls);
        _identityProvider.IsUnreachable = false;
        using var again = await client.GetAsync("/api/internal/me", CancellationToken);
        Assert.Equal(
            $"Bearer {_identityProvider.AccessToken}",
            Assert.Single(_forwardedCalls).Authorization
        );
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

        using var response = await client.GetAsync("/api/internal/me", CancellationToken);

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
        _identityProvider.Dispose();
    }

    // Over HTTPS, since outside Development the antiforgery and session cookies are
    // `Secure`. So that the client keeps them, and the BFF accepts them. It doesn't follow
    // redirects, so that it can sign in through the stand-in identity host.
    private HttpClient CreateClient() =>
        Factory.CreateClient(
            new WebApplicationFactoryClientOptions
            {
                BaseAddress = new Uri("https://localhost"),
                AllowAutoRedirect = false,
            }
        );

    private static async Task<JsonElement> UserAsync(HttpClient client)
    {
        using var response = await client.GetAsync("/bff/user", CancellationToken);
        response.EnsureSuccessStatusCode();

        return await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
    }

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
        string TraceParent,
        string Authorization
    );
}
