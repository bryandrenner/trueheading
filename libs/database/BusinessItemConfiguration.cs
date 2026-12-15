using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace B2cStarter.Database;

/// <summary>
/// How BusinessItems are stored, which is the exemplar for a later entity's. The
/// <see cref="ProductDbContext"/> finds it, and adds the <see cref="Tenancy.TeamFilter"/>.
/// </summary>
internal sealed class BusinessItemConfiguration : IEntityTypeConfiguration<BusinessItem>
{
    public void Configure(EntityTypeBuilder<BusinessItem> item)
    {
        item.ToTable(
            "business_items",
            table =>
            {
                table.HasCheckConstraint("ck_business_items_tier", "tier IN ('A', 'B', 'C')");
                table.HasCheckConstraint(
                    "ck_business_items_ends_at_starts_at",
                    "ends_at >= starts_at"
                );
                // Only a draft may leave out a field but its notes.
                table.HasCheckConstraint(
                    "ck_business_items_complete",
                    "is_draft OR (name IS NOT NULL AND starts_at IS NOT NULL AND ends_at IS NOT NULL AND measure IS NOT NULL AND rank IS NOT NULL AND tier IS NOT NULL)"
                );
            }
        );
        item.Property(i => i.Id).ValueGeneratedNever();
        item.Property(i => i.CanonicalId)
            .HasMaxLength(BusinessItemContent.CanonicalIdMaxLength)
            .UseCollation(ProductDbContext.CaseInsensitiveCollation);
        item.Property(i => i.Name).HasMaxLength(BusinessItemContent.NameMaxLength);
        item.Property(i => i.Measure)
            .HasPrecision(BusinessItemContent.MeasurePrecision, BusinessItemContent.MeasureScale);
        item.Property(i => i.Tier).HasMaxLength(1).HasConversion(BusinessItemTierNames);
        item.Property(i => i.Notes).HasMaxLength(BusinessItemContent.NotesMaxLength);
        // Every item that's there already is in its first version.
        item.Property(i => i.Version)
            .HasDefaultValue(1)
            .ValueGeneratedNever()
            .IsConcurrencyToken();
        item.Property(i => i.CreatedDevice).HasMaxLength(BusinessItem.DeviceMaxLength);
        item.Property(i => i.UpdatedDevice).HasMaxLength(BusinessItem.DeviceMaxLength);

        item.HasOne<Team>().WithMany().HasForeignKey(i => i.TeamId);
        // A team's items outlive the user who wrote them, such as in a shared team, so
        // deleting a user must first decide what becomes of what they wrote.
        item.HasOne<User>()
            .WithMany()
            .HasForeignKey(i => i.CreatedBy)
            .OnDelete(DeleteBehavior.Restrict);
        item.HasOne<User>()
            .WithMany()
            .HasForeignKey(i => i.UpdatedBy)
            .OnDelete(DeleteBehavior.Restrict);

        // Unique within a team, enforced here, so that concurrent saves can't both
        // take one. The canonical ID's collation ignores case, so its index does. They
        // leave out the trash, which holds nothing unique, so that a trashed item's
        // values are free for another, and restoring it can be refused. A list outside
        // the trash sorts by them, though one of the trash doesn't.
        item.HasIndex(i => new { i.TeamId, i.CanonicalId })
            .IsUnique()
            .HasFilter(OutsideTheTrash)
            .HasDatabaseName(BusinessItemIndexes.TeamCanonicalId);
        item.HasIndex(i => new { i.TeamId, i.Rank })
            .IsUnique()
            .HasFilter(OutsideTheTrash)
            .HasDatabaseName(BusinessItemIndexes.TeamRank);

        // What a team's items can be sorted by, besides the two above, each then by its
        // ID, as a page's cursor breaks ties, so that the database reads them in order.
        item.HasIndex(i => new
        {
            i.TeamId,
            i.Name,
            i.Id,
        });
        item.HasIndex(i => new
        {
            i.TeamId,
            i.StartsAt,
            i.Id,
        });
        item.HasIndex(i => new
        {
            i.TeamId,
            i.EndsAt,
            i.Id,
        });
        item.HasIndex(i => new
        {
            i.TeamId,
            i.Measure,
            i.Id,
        });
        item.HasIndex(i => new
        {
            i.TeamId,
            i.Tier,
            i.Id,
        });
        // How the drafts are listed, with the latest changed first.
        item.HasIndex(i => new
        {
            i.TeamId,
            i.UpdatedAt,
            i.Id,
        });
        // How the trash is listed, with the latest first.
        item.HasIndex(i => new
        {
            i.TeamId,
            i.DeletedAt,
            i.Id,
        });

        item.HasIndex(i => i.CreatedBy);
        item.HasIndex(i => i.UpdatedBy);
    }

    // The items that a unique index covers, as PostgreSQL matches it to a query's own
    // `deleted_at IS NULL`, such as a list's outside the trash.
    private const string OutsideTheTrash = "deleted_at IS NULL";

    // Stored by name, rather than by number, so that a query reads, and reordering the
    // enum changes nothing stored. Each name is fixed here, rather than taken from the
    // enum's, so that renaming a member can't change what's stored.
    private static readonly ValueConverter<BusinessItemTier, string> BusinessItemTierNames = new(
        tier =>
            tier == BusinessItemTier.A ? "A"
            : tier == BusinessItemTier.B ? "B"
            : "C",
        name =>
            name == "A" ? BusinessItemTier.A
            : name == "B" ? BusinessItemTier.B
            : BusinessItemTier.C
    );
}
