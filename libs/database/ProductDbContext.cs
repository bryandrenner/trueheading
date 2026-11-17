using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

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

    public DbSet<User> Users => Set<User>();

    public DbSet<Team> Teams => Set<Team>();

    public DbSet<Membership> Memberships => Set<Membership>();

    public DbSet<LegalAcceptance> LegalAcceptances => Set<LegalAcceptance>();

    // Every ID is a UUIDv7, which the code that adds a row generates, with
    // `Guid.CreateVersion7`, from the injected clock, as the technical spec says.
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

        modelBuilder.Entity<User>(user =>
        {
            user.ToTable("users");
            user.HasKey(u => u.Id).HasName("pk_users");
            user.Property(u => u.Id).ValueGeneratedNever();
            user.Property(u => u.Id).HasColumnName("id");
            user.Property(u => u.Subject)
                .HasColumnName("subject")
                .HasMaxLength(User.SubjectMaxLength);
            user.Property(u => u.DisplayName)
                .HasColumnName("display_name")
                .HasMaxLength(User.DisplayNameMaxLength);
            user.Property(u => u.AttestedMinimumAge).HasColumnName("attested_minimum_age");
            user.Property(u => u.AgeAttestedAt).HasColumnName("age_attested_at");
            user.Property(u => u.JoinedAt).HasColumnName("joined_at");

            // How each call finds its user, and what makes joining twice create nothing.
            user.HasIndex(u => u.Subject).IsUnique().HasDatabaseName("ix_users_subject");
        });

        modelBuilder.Entity<Team>(team =>
        {
            team.ToTable("teams");
            team.HasKey(t => t.Id).HasName("pk_teams");
            team.Property(t => t.Id).ValueGeneratedNever();
            team.Property(t => t.Id).HasColumnName("id");
            team.Property(t => t.CreatedAt).HasColumnName("created_at");
        });

        modelBuilder.Entity<Membership>(membership =>
        {
            membership.ToTable("memberships");
            membership.HasKey(m => m.Id).HasName("pk_memberships");
            membership.Property(m => m.Id).ValueGeneratedNever();
            membership.Property(m => m.Id).HasColumnName("id");
            membership.Property(m => m.TeamId).HasColumnName("team_id");
            membership.Property(m => m.UserId).HasColumnName("user_id");
            membership
                .Property(m => m.Role)
                .HasColumnName("role")
                .HasMaxLength(16)
                .HasConversion(TeamRoleNames);
            membership.Property(m => m.CreatedAt).HasColumnName("created_at");

            membership
                .HasOne(m => m.Team)
                .WithMany(t => t.Memberships)
                .HasForeignKey(m => m.TeamId)
                .HasConstraintName("fk_memberships_teams_team_id");
            membership
                .HasOne(m => m.User)
                .WithMany(u => u.Memberships)
                .HasForeignKey(m => m.UserId)
                .HasConstraintName("fk_memberships_users_user_id");

            // A user has one place in a team.
            membership
                .HasIndex(m => new { m.TeamId, m.UserId })
                .IsUnique()
                .HasDatabaseName("ix_memberships_team_id_user_id");
            membership.HasIndex(m => m.UserId).HasDatabaseName("ix_memberships_user_id");
        });

        modelBuilder.Entity<LegalAcceptance>(acceptance =>
        {
            acceptance.ToTable("legal_acceptances");
            acceptance.HasKey(a => a.Id).HasName("pk_legal_acceptances");
            acceptance.Property(a => a.Id).ValueGeneratedNever();
            acceptance.Property(a => a.Id).HasColumnName("id");
            acceptance.Property(a => a.UserId).HasColumnName("user_id");
            acceptance
                .Property(a => a.Document)
                .HasColumnName("document")
                .HasMaxLength(32)
                .HasConversion(LegalDocumentNames);
            acceptance
                .Property(a => a.Version)
                .HasColumnName("version")
                .HasMaxLength(LegalAcceptance.VersionMaxLength);
            acceptance.Property(a => a.AcceptedAt).HasColumnName("accepted_at");

            acceptance
                .HasOne(a => a.User)
                .WithMany(u => u.LegalAcceptances)
                .HasForeignKey(a => a.UserId)
                .HasConstraintName("fk_legal_acceptances_users_user_id");

            // Accepting a version again records nothing more.
            acceptance
                .HasIndex(a => new
                {
                    a.UserId,
                    a.Document,
                    a.Version,
                })
                .IsUnique()
                .HasDatabaseName("ix_legal_acceptances_user_id_document_version");
        });
    }

    // Stored by name, rather than by number, so that a query reads, and reordering the
    // enum changes nothing stored. Each name is fixed here, rather than taken from the
    // enum's, so that renaming a member can't change what's stored.
    private static readonly ValueConverter<TeamRole, string> TeamRoleNames = new(
        role =>
            role == TeamRole.Owner ? "owner"
            : role == TeamRole.Member ? "member"
            : "viewer",
        name =>
            name == "owner" ? TeamRole.Owner
            : name == "member" ? TeamRole.Member
            : TeamRole.Viewer
    );

    private static readonly ValueConverter<LegalDocument, string> LegalDocumentNames = new(
        document => document == LegalDocument.Terms ? "terms" : "privacy_policy",
        name => name == "terms" ? LegalDocument.Terms : LegalDocument.PrivacyPolicy
    );
}
