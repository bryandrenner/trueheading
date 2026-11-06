using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// What the identity host publishes for its clients to find it by: OIDC discovery, and
/// its signing keys. The flows themselves need the database, so they're covered in
/// <c>apps/identity-database-tests</c>.
/// </summary>
public sealed class DiscoveryTests(IdentityFactory factory) : IClassFixture<IdentityFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Discovery_NamesTheAuthorizationAndTokenEndpoints()
    {
        var discovery = await DiscoveryAsync();

        Assert.Equal(
            "http://localhost/connect/authorize",
            discovery.GetProperty("authorization_endpoint").GetString()
        );
        Assert.Equal(
            "http://localhost/connect/token",
            discovery.GetProperty("token_endpoint").GetString()
        );
    }

    [Fact]
    public async Task Discovery_OffersOnlyTheCodeFlow_AndRefreshTokens()
    {
        var discovery = await DiscoveryAsync();

        Assert.Equal(["code"], Strings(discovery, "response_types_supported"));
        Assert.Equal(
            ["authorization_code", "refresh_token"],
            Strings(discovery, "grant_types_supported").Order()
        );
    }

    // `plain` would let whoever intercepts a code redeem it, since the challenge travels
    // in the authorization request.
    [Fact]
    public async Task Discovery_OffersOnlyS256ForPkce()
    {
        var discovery = await DiscoveryAsync();

        Assert.Equal(["S256"], Strings(discovery, "code_challenge_methods_supported"));
    }

    [Fact]
    public async Task Discovery_OffersTheSupportedScopes()
    {
        var discovery = await DiscoveryAsync();

        Assert.Equal(
            ["email", "offline_access", "openid"],
            Strings(discovery, "scopes_supported").Order()
        );
    }

    // A development certificate per workstation, or more, if hosts that started at once
    // each created one.
    [Fact]
    public async Task SigningKeys_ArePublished()
    {
        using var client = factory.CreateClient();
        var jwksUri = (await DiscoveryAsync()).GetProperty("jwks_uri").GetString();

        var keys = await client.GetFromJsonAsync<JsonElement>(jwksUri, CancellationToken);

        var published = keys.GetProperty("keys").EnumerateArray().ToList();
        Assert.NotEmpty(published);
        Assert.All(
            published,
            key =>
            {
                Assert.Equal("sig", key.GetProperty("use").GetString());
                Assert.Equal("RSA", key.GetProperty("kty").GetString());
                Assert.False(key.TryGetProperty("d", out _), "A private key part was published.");
            }
        );
    }

    // Rather than the sign-in UI, which gets every path outside the OIDC endpoints'.
    [Theory]
    [InlineData("/connect/nothing")]
    [InlineData("/.well-known/nothing")]
    public async Task UnknownOidcRoute_GetsNotFound(string path)
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    private async Task<JsonElement> DiscoveryAsync()
    {
        using var client = factory.CreateClient();
        return await client.GetFromJsonAsync<JsonElement>(
            "/.well-known/openid-configuration",
            CancellationToken
        );
    }

    private static IEnumerable<string?> Strings(JsonElement discovery, string name) =>
        discovery.GetProperty(name).EnumerateArray().Select(value => value.GetString());
}
