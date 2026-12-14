using B2cStarter.Identity.Database.Tests;
using B2cStarter.IdentityStore;
using B2cStarter.PostgresTesting;
using Microsoft.EntityFrameworkCore;

[assembly: AssemblyFixture(typeof(IdentityDatabaseServer))]

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// PostgreSQL, with the identity host's database migrated as the DB migrator would, once
/// for all these tests. Each test class clones the database, through an
/// <see cref="IdentityDatabaseFixture"/>.
/// </summary>
public sealed class IdentityDatabaseServer : IAsyncLifetime
{
    private readonly PostgresServer _postgres = new();
    private DatabaseTemplate? _template;

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        await _postgres.StartAsync(CancellationToken);
        _template = await _postgres.CreateTemplateAsync(
            "identity",
            MigrateAsync,
            CancellationToken
        );
    }

    /// <summary>A database of the test class's own, as migrated.</summary>
    public Task<ClonedDatabase> CloneAsync() =>
        (_template ?? throw new InvalidOperationException("PostgreSQL hasn't started.")).CloneAsync(
            CancellationToken
        );

    public ValueTask DisposeAsync() => _postgres.DisposeAsync();

    private static async Task MigrateAsync(string connectionString)
    {
        await using var context = new IdentityStoreDbContext(
            new DbContextOptionsBuilder<IdentityStoreDbContext>()
                .UseNpgsql(connectionString)
                .Options
        );
        await context.Database.MigrateAsync(CancellationToken);
    }
}
