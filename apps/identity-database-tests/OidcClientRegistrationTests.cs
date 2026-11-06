namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// The OIDC clients that the identity host registers from its settings when it starts.
/// </summary>
public sealed class OidcClientRegistrationTests(IdentityDatabaseFixture identity)
    : IClassFixture<IdentityDatabaseFixture>
{
    [Fact]
    public async Task Start_RegistersTheConfiguredClient()
    {
        using var _ = identity.CreateClient();

        var client = await identity.SingleOidcClientAsync();

        Assert.Equal(IdentityDatabaseFixture.ClientId, client.ClientId);
        Assert.Equal(
            [IdentityDatabaseFixture.RedirectUri],
            IdentityDatabaseFixture.RedirectUris(client)
        );
        Assert.NotEqual(IdentityDatabaseFixture.ClientSecret, client.ClientSecret);
    }
}
