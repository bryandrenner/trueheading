using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Migrations.Internal;

namespace B2cStarter.Database;

/// <summary>
/// The DB migrator's record of the migrations it applied, in the names that EF Core gives
/// it. The context's naming convention would rename its columns too, and no migration can
/// carry that out, since EF Core reads this table before it applies any. So the DB migrator
/// would fail on each database that it had migrated before.
/// </summary>
/// <remarks>
/// EF Core documents replacing this service as how to change the table's columns:
/// https://learn.microsoft.com/ef/core/managing-schemas/migrations/history-table.
/// The provider's implementation, which that derives from, is marked as internal, so an
/// upgrade of it could need a change here.
/// </remarks>
#pragma warning disable EF1001 // As the remarks say.
internal sealed class ProductMigrationsHistory(HistoryRepositoryDependencies dependencies)
    : NpgsqlHistoryRepository(dependencies)
#pragma warning restore EF1001
{
    protected override void ConfigureTable(EntityTypeBuilder<HistoryRow> history)
    {
        base.ConfigureTable(history);

        history.HasKey(row => row.MigrationId).HasName("PK___EFMigrationsHistory");
        history.Property(row => row.MigrationId).HasColumnName("MigrationId");
        history.Property(row => row.ProductVersion).HasColumnName("ProductVersion");
    }
}
