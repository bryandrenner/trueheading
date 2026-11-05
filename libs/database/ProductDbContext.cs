using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Database;

/// <summary>
/// The product's database. A change to its model needs a migration, which the DB
/// migrator applies before each start and rollout (see CONTRIBUTING.md).
/// </summary>
public sealed class ProductDbContext(DbContextOptions<ProductDbContext> options)
    : DbContext(options),
        IDataProtectionKeyContext
{
    /// <summary>
    /// The keys that protect cookies and antiforgery tokens, shared by every
    /// instance of a host, through <c>PersistKeysToDbContext</c>.
    /// </summary>
    public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        ArgumentNullException.ThrowIfNull(modelBuilder);

        // Named as PostgreSQL's own names are, in lowercase with underscores, so
        // that a query needn't quote them, as with `team_id` in the technical spec.
        modelBuilder.Entity<DataProtectionKey>(entity =>
        {
            entity.ToTable("data_protection_keys");
            entity.Property(key => key.Id).HasColumnName("id");
            entity.Property(key => key.FriendlyName).HasColumnName("friendly_name");
            entity.Property(key => key.Xml).HasColumnName("xml");
        });
    }
}
