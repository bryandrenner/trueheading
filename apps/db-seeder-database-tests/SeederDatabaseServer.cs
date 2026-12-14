using B2cStarter.Database;
using B2cStarter.DbSeeder.Database.Tests;
using B2cStarter.IdentityStore;
using B2cStarter.PostgresTesting;
using Microsoft.EntityFrameworkCore;

[assembly: AssemblyFixture(typeof(SeederDatabaseServer))]

namespace B2cStarter.DbSeeder.Database.Tests;

/// <summary>
/// PostgreSQL, with the product's and the identity host's databases, migrated as the DB
/// migrator would, once for all these tests. Each test clones both, through a
/// <see cref="SeederDatabaseFixture"/>.
/// </summary>
public sealed class SeederDatabaseServer : IAsyncLifetime
{
    private readonly PostgresServer _postgres = new();
    private DatabaseTemplate? _product;
    private DatabaseTemplate? _identity;

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        await _postgres.StartAsync(CancellationToken);
        _product = await _postgres.CreateTemplateAsync(
            "product",
            async connectionString =>
            {
                await using var context = SeederDatabaseFixture.NewProductContext(connectionString);
                await context.Database.MigrateAsync(CancellationToken);
            },
            CancellationToken
        );
        _identity = await _postgres.CreateTemplateAsync(
            "identity",
            async connectionString =>
            {
                await using var context = SeederDatabaseFixture.NewIdentityContext(
                    connectionString
                );
                await context.Database.MigrateAsync(CancellationToken);
            },
            CancellationToken
        );
    }

    /// <summary>A product's database of the test's own, as migrated.</summary>
    public Task<ClonedDatabase> CloneProductAsync() => CloneAsync(_product);

    /// <summary>An identity host's database of the test's own, as migrated.</summary>
    public Task<ClonedDatabase> CloneIdentityAsync() => CloneAsync(_identity);

    public ValueTask DisposeAsync() => _postgres.DisposeAsync();

    private static Task<ClonedDatabase> CloneAsync(DatabaseTemplate? template) =>
        (template ?? throw new InvalidOperationException("PostgreSQL hasn't started.")).CloneAsync(
            CancellationToken
        );
}
