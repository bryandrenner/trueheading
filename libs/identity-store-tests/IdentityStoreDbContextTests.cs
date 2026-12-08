using B2cStarter.IdentityStore;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.IdentityStore.Tests;

/// <summary>
/// What needs no database. The DB migrator's image tests apply the migrations to a
/// real one, in <c>apps/db-migrator-image-tests</c>.
/// </summary>
public sealed class IdentityStoreDbContextTests
{
    // Fails a change to the model that came without its migration, which would
    // otherwise reach a deployed environment as a missing column.
    [Fact]
    public void Model_MatchesItsMigrations()
    {
        using var context = new IdentityStoreDbContextFactory().CreateDbContext([]);

        Assert.False(context.Database.HasPendingModelChanges());
    }

    [Fact]
    public void Tables_AreNamedInTheDomainsTerms()
    {
        using var context = new IdentityStoreDbContextFactory().CreateDbContext([]);

        var tables = context.Model.GetEntityTypes().Select(entity => entity.GetTableName());

        Assert.Equal(
            [
                "data_protection_keys",
                "identities",
                "identity_claims",
                "identity_logins",
                "identity_tokens",
                "oidc_authorizations",
                "oidc_clients",
                "oidc_scopes",
                "oidc_tokens",
                "pending_email_changes",
                "pending_sign_ins",
            ],
            tables.Order()
        );
    }

    // So that a query needn't quote them, as with the product's database.
    [Fact]
    public void Columns_AreLowercaseWithUnderscores()
    {
        using var context = new IdentityStoreDbContextFactory().CreateDbContext([]);

        var columns = context
            .Model.GetEntityTypes()
            .SelectMany(entity => entity.GetProperties())
            .Select(property => property.GetColumnName());

        Assert.All(columns, column => Assert.Matches("^[a-z][a-z0-9_]*$", column));
    }

    // UUIDv7, which Npgsql generates for a key that's left unset, per the technical
    // spec's identifier format.
    [Fact]
    public void IdentityIds_AreUuids()
    {
        using var context = new IdentityStoreDbContextFactory().CreateDbContext([]);

        var id = context
            .Model.GetEntityTypes()
            .Single(entity => entity.GetTableName() == "identities")
            .FindPrimaryKey()!
            .Properties.Single();

        Assert.Equal("uuid", id.GetColumnType());
    }
}
