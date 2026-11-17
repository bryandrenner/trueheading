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

    // So that a query needn't quote them, as the technical spec says.
    [Fact]
    public void EveryTableAndColumn_IsNamedInLowercaseWithUnderscores()
    {
        using var context = new ProductDbContextFactory().CreateDbContext([]);

        var names = context
            .Model.GetEntityTypes()
            .SelectMany(table =>
                table
                    .GetProperties()
                    .Select(column => column.GetColumnName())
                    .Prepend(table.GetTableName()!)
            )
            .ToList();

        Assert.Contains("users", names);
        Assert.All(names, name => Assert.Matches("^[a-z][a-z0-9_]*$", name));
    }

    [Fact]
    public void Migrations_AddUsersAndTeams_AfterTheDataProtectionKeys()
    {
        using var context = new ProductDbContextFactory().CreateDbContext([]);

        Assert.EndsWith("_AddUsersAndTeams", context.Database.GetMigrations().ElementAt(1));
    }
}
