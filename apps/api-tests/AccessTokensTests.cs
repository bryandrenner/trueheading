using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Joining;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace B2cStarter.Api.Tests;

/// <summary>
/// Which callers the API accepts: only those whose access token the identity host issued
/// for the API, and which hasn't expired, unless an operation is marked anonymous.
/// </summary>
public sealed class AccessTokensTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public static TheoryData<string, string> RefusedTokens =>
        new()
        {
            { "expired", TestTokens.Issue(issuedAt: TestTokens.Now - TimeSpan.FromMinutes(6)) },
            { "from another issuer", TestTokens.Issue(issuer: "https://elsewhere.example.test/") },
            { "for another audience", TestTokens.Issue(audience: "web-client") },
            { "signed with another key", TestTokens.Issue(key: TestTokens.UntrustedKey) },
            { "not a token", "not-a-token" },
        };

    [Fact]
    public async Task Call_WithAnAccessTokenForTheApi_IsAccepted()
    {
        using var client = factory.CreateSignedInClient();

        using var response = await CallAnOperationAsync(client);

        AssertAccepted(response);
    }

    [Fact]
    public async Task Call_WithAnAccessTokenAboutToExpire_IsAccepted()
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = Bearer(
            TestTokens.Issue(
                issuedAt: TestTokens.Now - TimeSpan.FromMinutes(5) + TimeSpan.FromSeconds(1)
            )
        );

        using var response = await CallAnOperationAsync(client);

        AssertAccepted(response);
    }

    [Fact]
    public async Task Call_WithoutAnAccessToken_GetsAnUnauthorizedProblem()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/internal/me", CancellationToken);

        await AssertUnauthorizedProblemAsync(response);
    }

    [Theory]
    [MemberData(nameof(RefusedTokens))]
    public async Task Call_WithAnAccessToken_ThatIs_GetsAnUnauthorizedProblem(
        string because,
        string token
    )
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = Bearer(token);

        using var response = await client.GetAsync("/internal/me", CancellationToken);

        await AssertUnauthorizedProblemAsync(response, because);
    }

    // So that a signed-out caller learns nothing of which operations exist.
    [Fact]
    public async Task UnknownRoute_WithoutAnAccessToken_GetsAnUnauthorizedProblem()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/no-such-route", CancellationToken);

        await AssertUnauthorizedProblemAsync(response);
    }

    // The fallback policy requires a signed-in caller of an operation that says nothing,
    // but saying so makes each operation's access a decision that its author made.
    [Fact]
    public void EveryOperation_RequiresASignedInCaller_OrIsMarkedAnonymous()
    {
        var endpoints = factory
            .Services.GetRequiredService<EndpointDataSource>()
            .Endpoints.OfType<RouteEndpoint>()
            .ToList();

        Assert.NotEmpty(endpoints);
        Assert.All(
            endpoints,
            endpoint =>
                Assert.True(
                    endpoint.Metadata.GetMetadata<IAllowAnonymous>() is not null
                        || endpoint.Metadata.GetMetadata<IAuthorizeData>() is not null,
                    $"{endpoint.DisplayName} neither requires authorization nor allows anonymous callers. "
                        + "Call RequireAuthorization or AllowAnonymous on it, or on its route group."
                )
        );
    }

    // So that no product operation forgets to ask whether its caller has joined.
    [Fact]
    public void EverySignedInOperation_SaysWhetherItsCallerMustHaveJoined()
    {
        var endpoints = factory
            .Services.GetRequiredService<EndpointDataSource>()
            .Endpoints.OfType<RouteEndpoint>()
            .Where(endpoint => endpoint.Metadata.GetMetadata<IAllowAnonymous>() is null)
            .ToList();

        Assert.NotEmpty(endpoints);
        Assert.All(
            endpoints,
            endpoint =>
                Assert.True(
                    endpoint.Metadata.GetMetadata<JoinRequirement>() is not null,
                    $"{endpoint.DisplayName} doesn't say whether its caller must have joined. "
                        + "Map it in a route group that calls RequireJoined."
                )
        );
    }

    [Fact]
    public void MissingAuthority_FailsStartup_NamingTheSetting()
    {
        using var unconfiguredFactory = factory.WithWebHostBuilder(builder =>
            builder.UseSetting("Oidc:Authority", "")
        );

        var error = Assert.Throws<OptionsValidationException>(() =>
            unconfiguredFactory.CreateClient()
        );

        Assert.Contains("Oidc__Authority", error.Message, StringComparison.Ordinal);
    }

    // Every product operation needs the database, which these tests have none of, so
    // this calls one that answers a request that's missing everything without it.
    private static Task<HttpResponseMessage> CallAnOperationAsync(HttpClient client) =>
        client.PostAsJsonAsync("/internal/join", new { }, CancellationToken);

    // Past the access token's check, to the operation, which refuses the empty request.
    private static void AssertAccepted(HttpResponseMessage response) =>
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);

    private static AuthenticationHeaderValue Bearer(string token) => new("Bearer", token);

    private static async Task AssertUnauthorizedProblemAsync(
        HttpResponseMessage response,
        string because = ""
    )
    {
        Assert.True(
            response.StatusCode == HttpStatusCode.Unauthorized,
            $"A token that's {because} got {response.StatusCode}."
        );
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        using var problem = await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(CancellationToken),
            cancellationToken: CancellationToken
        );
        Assert.Equal("unauthorized", problem.RootElement.GetProperty("code").GetString());
        Assert.Equal("Bearer", Assert.Single(response.Headers.WwwAuthenticate).Scheme);
    }
}
