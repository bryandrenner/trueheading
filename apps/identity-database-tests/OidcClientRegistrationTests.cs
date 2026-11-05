using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// The OIDC clients that the identity host registers from its settings when it starts.
/// </summary>
public sealed class OidcClientRegistrationTests(IdentityDatabaseFixture identity)
    : IClassFixture<IdentityDatabaseFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Start_RegistersTheConfiguredClient()
    {
        using var _ = identity.CreateClient();

        var client = await SingleClientAsync();

        Assert.Equal(IdentityDatabaseFixture.ClientId, client.ClientId);
        Assert.Equal([IdentityDatabaseFixture.RedirectUri], RedirectUris(client.RedirectUris));
        Assert.NotEqual(IdentityDatabaseFixture.ClientSecret, client.ClientSecret);
    }

    // So that every environment gets its clients, and a change to one takes effect,
    // without the seeder.
    [Fact]
    public async Task NextStart_WithAChangedClient_UpdatesIt_RatherThanAddingAnother()
    {
        const string changed = "https://client.example.test/changed";
        using var _ = identity.CreateClient();

        await using var restarted = identity.WithClientRedirectingTo(changed);
        using var __ = restarted.CreateClient();

        var client = await SingleClientAsync();
        Assert.Equal([changed], RedirectUris(client.RedirectUris));
    }

    private async Task<OpenIddict.EntityFrameworkCore.Models.OpenIddictEntityFrameworkCoreApplication<Guid>> SingleClientAsync()
    {
        await using var context = identity.NewContext();
        return Assert.Single(
            await context
                .Set<OpenIddict.EntityFrameworkCore.Models.OpenIddictEntityFrameworkCoreApplication<Guid>>()
                .ToListAsync(CancellationToken)
        );
    }

    // OpenIddict keeps them as a JSON array.
    private static string[] RedirectUris(string? json) =>
        JsonSerializer.Deserialize<string[]>(json ?? "[]") ?? [];
}
