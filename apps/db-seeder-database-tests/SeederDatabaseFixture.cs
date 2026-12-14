using B2cStarter.Database;
using B2cStarter.DbSeeder;
using B2cStarter.DbSeeder.DataSets;
using B2cStarter.IdentityStore;
using B2cStarter.PostgresTesting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace B2cStarter.DbSeeder.Database.Tests;

/// <summary>
/// The product's and the identity host's databases, of a test's own, cloned from
/// <see cref="SeederDatabaseServer"/>'s, to which it connects as the superuser, as the DB
/// seeder does. Each test takes it as a field.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(SeederDatabaseServer server) : IAsyncLifetime
/// {
///     private readonly SeederDatabaseFixture _database = new(server);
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
public sealed class SeederDatabaseFixture(SeederDatabaseServer server) : IAsyncLifetime
{
    private ClonedDatabase? _product;
    private ClonedDatabase? _identity;

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    /// <summary>What the API asks of a user now, from its own settings.</summary>
    internal static JoinRequirements CurrentJoinRequirements =>
        JoinRequirements.FromApiSettings().Get<JoinRequirements>()
        ?? throw new InvalidOperationException("The API's settings have no Join section.");

    public async ValueTask InitializeAsync()
    {
        _product = await server.CloneProductAsync();
        _identity = await server.CloneIdentityAsync();
    }

    public async ValueTask DisposeAsync()
    {
        foreach (var database in new[] { _product, _identity }.OfType<ClonedDatabase>())
        {
            await database.DisposeAsync();
        }
    }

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

    public ProductDbContext NewProductContext() => NewProductContext(ConnectionStringTo(_product));

    public IdentityStoreDbContext NewIdentityContext() =>
        NewIdentityContext(ConnectionStringTo(_identity));

    internal static ProductDbContext NewProductContext(string connectionString) =>
        new(new DbContextOptionsBuilder<ProductDbContext>().UseNpgsql(connectionString).Options);

    internal static IdentityStoreDbContext NewIdentityContext(string connectionString) =>
        new(
            new DbContextOptionsBuilder<IdentityStoreDbContext>()
                .UseNpgsql(connectionString)
                .Options
        );

    private static string ConnectionStringTo(ClonedDatabase? database) =>
        (
            database ?? throw new InvalidOperationException("The databases haven't been cloned.")
        ).ConnectionString;
}
