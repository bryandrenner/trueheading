using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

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
    public void EveryTableColumnKeyAndIndex_IsNamedInLowercaseWithUnderscores()
    {
        using var context = new ProductDbContextFactory().CreateDbContext([]);

        var names = context
            .Model.GetEntityTypes()
            .SelectMany(entity =>
                entity
                    .GetProperties()
                    .Select(column => column.GetColumnName())
                    .Concat(entity.GetKeys().Select(key => key.GetName()))
                    .Concat(entity.GetForeignKeys().Select(key => key.GetConstraintName()))
                    .Concat(entity.GetIndexes().Select(index => index.GetDatabaseName()))
                    .Prepend(entity.GetTableName())
            )
            .ToList();

        // One of each kind, so that none is left out unnoticed.
        Assert.Contains("memberships", names);
        Assert.Contains("team_id", names);
        Assert.Contains("pk_memberships", names);
        Assert.Contains("fk_memberships_teams_team_id", names);
        Assert.Contains("ix_memberships_user_id", names);
        Assert.All(names, name => Assert.Matches("^[a-z][a-z0-9_]*$", name));
    }

    // The databases that were migrated before the context took its names from a convention
    // have these, so under any others the DB migrator couldn't read what it has applied.
    [Fact]
    public void MigrationsHistory_KeepsTheNamesThatExistingDatabasesHave()
    {
        using var context = new ProductDbContextFactory().CreateDbContext([]);

        var script = context.GetService<IHistoryRepository>().GetCreateScript();

        Assert.Contains("CREATE TABLE \"__EFMigrationsHistory\"", script);
        Assert.Contains("\"MigrationId\" character varying(150)", script);
        Assert.Contains("\"ProductVersion\" character varying(32)", script);
        Assert.Contains("CONSTRAINT \"PK___EFMigrationsHistory\"", script);
    }

    [Fact]
    public void Migrations_AddUsersAndTeams_AfterTheDataProtectionKeys()
    {
        using var context = new ProductDbContextFactory().CreateDbContext([]);

        Assert.EndsWith("_AddUsersAndTeams", context.Database.GetMigrations().ElementAt(1));
    }
}
