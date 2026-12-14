using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace B2cStarter.Database;

internal sealed class LegalAcceptanceConfiguration : IEntityTypeConfiguration<LegalAcceptance>
{
    public void Configure(EntityTypeBuilder<LegalAcceptance> acceptance)
    {
        acceptance.ToTable("legal_acceptances");
        acceptance.Property(a => a.Id).ValueGeneratedNever();
        acceptance.Property(a => a.Document).HasMaxLength(32).HasConversion(LegalDocumentNames);
        acceptance.Property(a => a.Version).HasMaxLength(LegalAcceptance.VersionMaxLength);

        acceptance
            .HasOne(a => a.User)
            .WithMany(u => u.LegalAcceptances)
            .HasForeignKey(a => a.UserId);

        // Accepting a version again records nothing more.
        acceptance
            .HasIndex(a => new
            {
                a.UserId,
                a.Document,
                a.Version,
            })
            .IsUnique();
    }

    // Stored by fixed names, for the reasons that `BusinessItemConfiguration` gives.
    private static readonly ValueConverter<LegalDocument, string> LegalDocumentNames = new(
        document => document == LegalDocument.Terms ? "terms" : "privacy_policy",
        name => name == "terms" ? LegalDocument.Terms : LegalDocument.PrivacyPolicy
    );
}
