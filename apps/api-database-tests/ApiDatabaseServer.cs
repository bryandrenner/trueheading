using B2cStarter.Api.Database.Tests;
using B2cStarter.Database;
using B2cStarter.DbMigrator;
using B2cStarter.PostgresTesting;
using Microsoft.EntityFrameworkCore;

[assembly: AssemblyFixture(typeof(ApiDatabaseServer))]

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// PostgreSQL, with the API's database migrated as the DB migrator would, and the API's
/// role, once for all these tests. Each test clones the database, through an
/// <see cref="ApiDatabaseFixture"/>.
/// </summary>
public sealed class ApiDatabaseServer : IAsyncLifetime
{
    public const string ApiRoleUsername = "b2c_starter_api";

    private readonly PostgresServer _postgres = new();
    private DatabaseTemplate? _template;

    /// <summary>
    /// Generated, as the AppHost generates it, so that no password is in the repository.
    /// </summary>
    public string ApiRolePassword { get; } = Guid.NewGuid().ToString("N");

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        await _postgres.StartAsync(CancellationToken);
        _template = await _postgres.CreateTemplateAsync("api", MigrateAsync, CancellationToken);
    }

    /// <summary>A database of the test's own, as migrated.</summary>
    public Task<ClonedDatabase> CloneAsync() =>
        (_template ?? throw new InvalidOperationException("PostgreSQL hasn't started.")).CloneAsync(
            CancellationToken
        );

    /// <summary>
    /// Takes the databases away from the API, as an outage would, so a test that calls this
    /// needs a server of its own.
    /// </summary>
    public Task StopAsync() => _postgres.StopAsync(CancellationToken);

    public ValueTask DisposeAsync() => _postgres.DisposeAsync();

    private async Task MigrateAsync(string connectionString)
    {
        await using var context = new ProductDbContext(
            new DbContextOptionsBuilder<ProductDbContext>().UseNpgsql(connectionString).Options
        );
        await context.Database.MigrateAsync(CancellationToken);
        await DatabaseRole.EnsureAsync(
            context,
            ApiRoleUsername,
            ApiRolePassword,
            CancellationToken
        );
    }
}
