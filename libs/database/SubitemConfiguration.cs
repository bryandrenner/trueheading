using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace B2cStarter.Database;

/// <summary>
/// How subitems are stored, which is the exemplar for a later child entity's. The
/// <see cref="ProductDbContext"/> finds it, and adds the <see cref="Tenancy.TeamFilter"/>.
/// </summary>
internal sealed class SubitemConfiguration : IEntityTypeConfiguration<Subitem>
{
    public void Configure(EntityTypeBuilder<Subitem> subitem)
    {
        subitem.ToTable(
            "subitems",
            table =>
            {
                // The first of its month, so that two dates in one month can't both be
                // stored, and miss the unique index.
                table.HasCheckConstraint("ck_subitems_month", "extract(day FROM month) = 1");
                // Only a draft may leave out a field.
                table.HasCheckConstraint(
                    "ck_subitems_complete",
                    "is_draft OR (canonical_id IS NOT NULL AND name IS NOT NULL AND month IS NOT NULL)"
                );
            }
        );
        subitem.Property(s => s.Id).ValueGeneratedNever();
        subitem
            .Property(s => s.CanonicalId)
            .HasMaxLength(SubitemContent.CanonicalIdMaxLength)
            .UseCollation(ProductDbContext.CaseInsensitiveCollation);
        subitem.Property(s => s.Name).HasMaxLength(SubitemContent.NameMaxLength);
        subitem
            .Property(s => s.Version)
            .HasDefaultValue(1)
            .ValueGeneratedNever()
            .IsConcurrencyToken();
        subitem.Property(s => s.CreatedDevice).HasMaxLength(Subitem.DeviceMaxLength);
        subitem.Property(s => s.UpdatedDevice).HasMaxLength(Subitem.DeviceMaxLength);

        // Through its team too, so that a subitem can't be in another team than its business
        // item's, whatever writes it. Deleting the business item's row deletes its subitems,
        // until the worker purges the trash. The team's own foreign key is its business
        // item's, which deleting a team cascades through.
        subitem
            .HasOne<BusinessItem>()
            .WithMany()
            .HasForeignKey(s => new { s.TeamId, s.BusinessItemId })
            .HasPrincipalKey(i => new { i.TeamId, i.Id })
            .OnDelete(DeleteBehavior.Cascade);
        // As a business item's, a subitem outlives the user who wrote it.
        subitem
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(s => s.CreatedBy)
            .OnDelete(DeleteBehavior.Restrict);
        subitem
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(s => s.UpdatedBy)
            .OnDelete(DeleteBehavior.Restrict);

        // Unique among a business item's finished subitems outside the trash, enforced here,
        // so that concurrent saves can't both take one. The canonical ID's collation ignores
        // case, so its index does. They leave out drafts and the trash, which hold nothing
        // unique, as a business item's do. The list of finished subitems sorts by month,
        // through its index.
        subitem
            .HasIndex(s => new { s.BusinessItemId, s.CanonicalId })
            .IsUnique()
            .HasFilter(FinishedOutsideTheTrash)
            .HasDatabaseName(SubitemIndexes.BusinessItemCanonicalId);
        subitem
            .HasIndex(s => new { s.BusinessItemId, s.Month })
            .IsUnique()
            .HasFilter(FinishedOutsideTheTrash)
            .HasDatabaseName(SubitemIndexes.BusinessItemMonth);
        // How the drafts are listed, with the latest changed first, then by the ID, as a
        // page's cursor breaks ties.
        subitem.HasIndex(s => new
        {
            s.BusinessItemId,
            s.UpdatedAt,
            s.Id,
        });
        // How the trash is listed, with the latest deleted first.
        subitem.HasIndex(s => new
        {
            s.BusinessItemId,
            s.DeletedAt,
            s.Id,
        });

        subitem.HasIndex(s => s.CreatedBy);
        subitem.HasIndex(s => s.UpdatedBy);
    }

    // The subitems that a unique index covers, as PostgreSQL matches it to a query's own
    // `NOT is_draft AND deleted_at IS NULL`, such as the list of finished subitems.
    private const string FinishedOutsideTheTrash = "NOT is_draft AND deleted_at IS NULL";
}
