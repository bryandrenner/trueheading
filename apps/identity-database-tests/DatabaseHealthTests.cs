using System.Net;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>The identity host's health, which covers its database.</summary>
public sealed class DatabaseHealthTests(IdentityDatabaseFixture identity)
    : IClassFixture<IdentityDatabaseFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Health_WithTheDatabaseReachable_ReportsHealthy()
    {
        using var client = identity.CreateClient();

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }
}
