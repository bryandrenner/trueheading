using B2cStarter.Database;
using B2cStarter.DbSeeder;
using B2cStarter.DbSeeder.DataSets;
using B2cStarter.IdentityStore;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Testcontainers.PostgreSql;

namespace B2cStarter.DbSeeder.Database.Tests;

/// <summary>
/// Runs PostgreSQL in a container, with the product's and the identity host's databases,
/// migrated as the DB migrator would, and connects as the container's superuser, as the
/// DB seeder does, once for each test that takes it as a field.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests : IAsyncLifetime
/// {
///     private readonly SeederDatabaseFixture _database = new();
///
///     public ValueTask InitializeAsync() => _database.InitializeAsync();
///     public ValueTask DisposeAsync() => _database.DisposeAsync();
///
///     [Fact]
///     public async Task MyTest()
///     {
///         await _database.SeedAsync();
///         // ...
///     }
/// }
/// </code>
/// </example>
public sealed class SeederDatabaseFixture : IAsyncLifetime
{
    // Pinned by tag and digest, as the AppHost's is, so update them together.
    private const string PostgresImage =
        "docker.io/library/postgres:18.6@sha256:bd5dfa494a5a259704365813dbfa5fa6b3e69be7348d43b547f540c730478583";

    // With a password of its own, since a container may get the host port of one that's
    // gone. Their connection strings would otherwise be the same, and Npgsql would hand
    // this one a pooled connection to the other.
    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder(PostgresImage)
        .WithPassword(Guid.NewGuid().ToString("N"))
        .Build();

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    /// <summary>What the API asks of a user now, from its own settings.</summary>
    internal static JoinRequirements CurrentJoinRequirements =>
        JoinRequirements.FromApiSettings().Get<JoinRequirements>()
        ?? throw new InvalidOperationException("The API's settings have no Join section.");

    public async ValueTask InitializeAsync()
    {
        await _postgres.StartAsync(CancellationToken);

        await using var product = NewProductContext();
        await product.Database.MigrateAsync(CancellationToken);
        await using var identity = NewIdentityContext();
        await identity.Database.MigrateAsync(CancellationToken);
    }

    public ValueTask DisposeAsync() => _postgres.DisposeAsync();

    /// <summary>Applies the data sets, as the DB seeder does, with fresh contexts.</summary>
    internal async Task SeedAsync(JoinRequirements? join = null, params IDataSet[] dataSets)
    {
        await using var product = NewProductContext();
        await using var identity = NewIdentityContext();
        await Seeding.ApplyAsync(
            dataSets.Length == 0 ? [new DemoDataSet()] : dataSets,
            new SeedTarget(product, identity, join ?? CurrentJoinRequirements),
            CancellationToken
        );
    }

    public ProductDbContext NewProductContext() =>
        new(
            new DbContextOptionsBuilder<ProductDbContext>()
                .UseNpgsql(_postgres.GetConnectionString())
                .Options
        );

    // The identity host's database, on the same server, which migrating creates.
    public IdentityStoreDbContext NewIdentityContext() =>
        new(
            new DbContextOptionsBuilder<IdentityStoreDbContext>()
                .UseNpgsql(
                    new Npgsql.NpgsqlConnectionStringBuilder(_postgres.GetConnectionString())
                    {
                        Database = "b2c_starter_identity",
                    }.ConnectionString
                )
                .Options
        );
}
