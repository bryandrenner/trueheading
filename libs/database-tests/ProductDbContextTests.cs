using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Database.Tests;

/// <summary>
/// What needs no database. The DB migrator's image tests apply the migrations to
/// a real one, in <c>apps/db-migrator-image-tests</c>.
/// </summary>
public sealed class ProductDbContextTests
{
    // Fails a change to the model that came without its migration, which would
    // otherwise reach a deployed environment as a missing column.
    [Fact]
    public void Model_MatchesItsMigrations()
    {
        using var context = new ProductDbContextFactory().CreateDbContext([]);

        Assert.False(context.Database.HasPendingModelChanges());
    }

    [Fact]
    public void Migrations_StartWithTheDataProtectionKeys()
    {
        using var context = new ProductDbContextFactory().CreateDbContext([]);

        Assert.EndsWith("_AddDataProtectionKeys", context.Database.GetMigrations().First());
    }

    [Fact]
    public void DataProtectionKeys_MapToLowercaseNames()
    {
        using var context = new ProductDbContextFactory().CreateDbContext([]);

        var table = context.Model.GetEntityTypes().Single();

        Assert.Equal("data_protection_keys", table.GetTableName());
    }
}
