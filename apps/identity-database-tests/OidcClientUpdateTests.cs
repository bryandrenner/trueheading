namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// A registered OIDC client whose settings change between the identity host's starts.
/// </summary>
// MAINTAINER: Keep this apart from OidcClientRegistrationTests. It leaves the client
// changed in its fixture's database, which a test sharing that fixture would then see.
public sealed class OidcClientUpdateTests(IdentityDatabaseFixture identity)
    : IClassFixture<IdentityDatabaseFixture>
{
    // So that every environment gets its clients, and a change to one takes effect,
    // without the seeder.
    [Fact]
    public async Task NextStart_WithAChangedClient_UpdatesIt_RatherThanAddingAnother()
    {
        const string changed = "https://client.example.test/changed";
        using var _ = identity.CreateClient();

        await using var restarted = identity.WithClientRedirectingTo(changed);
        using var __ = restarted.CreateClient();

        var client = await identity.SingleOidcClientAsync();
        Assert.Equal([changed], IdentityDatabaseFixture.RedirectUris(client));
    }
}
