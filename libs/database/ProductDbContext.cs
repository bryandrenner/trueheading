using System.Linq.Expressions;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace B2cStarter.Database;

/// <summary>
/// The product's database. A change to its model needs a migration, which the DB
/// migrator applies before each start and rollout (see "Add a database migration", in
/// docs/engineering/how-tos/local-development.md).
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

    public DbSet<BusinessItem> BusinessItems => Set<BusinessItem>();

    /// <summary>
    /// The collation of a column that ignores case, such as a canonical ID's, for its
    /// comparisons, and so for its unique index, through ICU, as the technical spec says.
    /// </summary>
    public const string CaseInsensitiveCollation = "case_insensitive";

    /// <summary>
    /// The team that this context acts in, to which <see cref="Tenancy.TeamFilter"/>
    /// limits each query on a team-owned entity, or none, when such a query finds nothing.
    /// </summary>
    public Guid? ActingTeamId { get; private set; }

    /// <summary>
    /// Acts as the user, in the team, for the rest of the current transaction: the query
    /// filters limit each query to the team, and row-level security admits the API's
    /// role only to the team's rows, and to the user's own memberships. With no team,
    /// they admit no team's rows, as before this is called.
    /// </summary>
    /// <exception cref="InvalidOperationException">No transaction is open.</exception>
    public async Task ActAsync(Guid userId, Guid? teamId, CancellationToken cancellationToken)
    {
        // The database's settings last only until the transaction ends, so that a pooled
        // connection can't carry one request's team into another's.
        if (Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException(
                "Begin a transaction first. The team is set only for the transaction."
            );
        }

        // `set_config` with `true` is `SET LOCAL`, which takes no parameters. The
        // policies read an empty setting as none.
        var user = userId.ToString();
        var team = teamId?.ToString() ?? "";
        await Database.ExecuteSqlAsync(
            $"SELECT set_config('app.user_id', {user}, true), set_config('app.team_id', {team}, true)",
            cancellationToken
        );
        ActingTeamId = teamId;
    }

    // Every ID is a UUIDv7, which the code that adds a row generates, with
    // `Guid.CreateVersion7`, from the injected clock, as the technical spec says.
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        ArgumentNullException.ThrowIfNull(modelBuilder);

        // Equal at ICU's second strength, which ignores case, but not accents.
        modelBuilder.HasCollation(
            CaseInsensitiveCollation,
            locale: "und-u-ks-level2",
            provider: "icu",
            deterministic: false
        );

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

            // A team is its own tenant, so it's limited by its own ID.
            team.HasQueryFilter(Tenancy.TeamFilter, t => t.Id == ActingTeamId);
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

        modelBuilder.Entity<BusinessItem>(item =>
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
            item.HasKey(i => i.Id).HasName("pk_business_items");
            item.Property(i => i.Id).ValueGeneratedNever();
            item.Property(i => i.Id).HasColumnName("id");
            item.Property(i => i.TeamId).HasColumnName("team_id");
            item.Property(i => i.CanonicalId)
                .HasColumnName("canonical_id")
                .HasMaxLength(BusinessItemContent.CanonicalIdMaxLength)
                .UseCollation(CaseInsensitiveCollation);
            item.Property(i => i.IsDraft).HasColumnName("is_draft");
            item.Property(i => i.Name)
                .HasColumnName("name")
                .HasMaxLength(BusinessItemContent.NameMaxLength);
            item.Property(i => i.StartsAt).HasColumnName("starts_at");
            item.Property(i => i.EndsAt).HasColumnName("ends_at");
            item.Property(i => i.Measure)
                .HasColumnName("measure")
                .HasPrecision(
                    BusinessItemContent.MeasurePrecision,
                    BusinessItemContent.MeasureScale
                );
            item.Property(i => i.Rank).HasColumnName("rank");
            item.Property(i => i.Tier)
                .HasColumnName("tier")
                .HasMaxLength(1)
                .HasConversion(BusinessItemTierNames);
            item.Property(i => i.Notes)
                .HasColumnName("notes")
                .HasMaxLength(BusinessItemContent.NotesMaxLength);
            // Every item that's there already is in its first version.
            item.Property(i => i.Version)
                .HasColumnName("version")
                .HasDefaultValue(1)
                .ValueGeneratedNever()
                .IsConcurrencyToken();
            item.Property(i => i.DeletedAt).HasColumnName("deleted_at");
            item.Property(i => i.CreatedAt).HasColumnName("created_at");
            item.Property(i => i.CreatedBy).HasColumnName("created_by");
            item.Property(i => i.CreatedDevice)
                .HasColumnName("created_device")
                .HasMaxLength(BusinessItem.DeviceMaxLength);
            item.Property(i => i.UpdatedAt).HasColumnName("updated_at");
            item.Property(i => i.UpdatedBy).HasColumnName("updated_by");
            item.Property(i => i.UpdatedDevice)
                .HasColumnName("updated_device")
                .HasMaxLength(BusinessItem.DeviceMaxLength);

            item.HasOne<Team>()
                .WithMany()
                .HasForeignKey(i => i.TeamId)
                .HasConstraintName("fk_business_items_teams_team_id");
            // A team's items outlive the user who wrote them, such as in a shared team, so
            // deleting a user must first decide what becomes of what they wrote.
            item.HasOne<User>()
                .WithMany()
                .HasForeignKey(i => i.CreatedBy)
                .HasConstraintName("fk_business_items_users_created_by")
                .OnDelete(DeleteBehavior.Restrict);
            item.HasOne<User>()
                .WithMany()
                .HasForeignKey(i => i.UpdatedBy)
                .HasConstraintName("fk_business_items_users_updated_by")
                .OnDelete(DeleteBehavior.Restrict);

            // Unique within a team, enforced here, so that concurrent saves can't both
            // take one. The canonical ID's collation ignores case, so its index does. They
            // cover the trash's items too, which keep theirs, so that restoring can't conflict.
            item.HasIndex(i => new { i.TeamId, i.CanonicalId })
                .IsUnique()
                .HasDatabaseName(BusinessItemIndexes.TeamCanonicalId);
            item.HasIndex(i => new { i.TeamId, i.Rank })
                .IsUnique()
                .HasDatabaseName(BusinessItemIndexes.TeamRank);

            // What a team's items can be sorted by, besides the two above, each then by its
            // ID, as a page's cursor breaks ties, so that the database reads them in order.
            item.HasIndex(i => new
                {
                    i.TeamId,
                    i.Name,
                    i.Id,
                })
                .HasDatabaseName("ix_business_items_team_id_name_id");
            item.HasIndex(i => new
                {
                    i.TeamId,
                    i.StartsAt,
                    i.Id,
                })
                .HasDatabaseName("ix_business_items_team_id_starts_at_id");
            item.HasIndex(i => new
                {
                    i.TeamId,
                    i.EndsAt,
                    i.Id,
                })
                .HasDatabaseName("ix_business_items_team_id_ends_at_id");
            item.HasIndex(i => new
                {
                    i.TeamId,
                    i.Measure,
                    i.Id,
                })
                .HasDatabaseName("ix_business_items_team_id_measure_id");
            item.HasIndex(i => new
                {
                    i.TeamId,
                    i.Tier,
                    i.Id,
                })
                .HasDatabaseName("ix_business_items_team_id_tier_id");
            item.HasIndex(i => new
                {
                    i.TeamId,
                    i.IsDraft,
                    i.Id,
                })
                .HasDatabaseName("ix_business_items_team_id_is_draft_id");
            // How the trash is listed, with the latest first.
            item.HasIndex(i => new
                {
                    i.TeamId,
                    i.DeletedAt,
                    i.Id,
                })
                .HasDatabaseName("ix_business_items_team_id_deleted_at_id");

            item.HasIndex(i => i.CreatedBy).HasDatabaseName("ix_business_items_created_by");
            item.HasIndex(i => i.UpdatedBy).HasDatabaseName("ix_business_items_updated_by");
        });

        foreach (
            var entity in modelBuilder
                .Model.GetEntityTypes()
                .Where(entity => entity.ClrType.IsAssignableTo(typeof(ITeamOwned)))
        )
        {
            FilterByTeam(modelBuilder.Entity(entity.ClrType));
        }
    }

    // Built for each team-owned entity, so that a new one is filtered without asking.
    // It reads `ActingTeamId` from the context it runs in, as a parameter, though the
    // model is built once.
    private void FilterByTeam(EntityTypeBuilder entity)
    {
        var row = Expression.Parameter(entity.Metadata.ClrType, "row");
        var filter = Expression.Lambda(
            Expression.Equal(
                Expression.Convert(
                    Expression.Property(row, nameof(ITeamOwned.TeamId)),
                    typeof(Guid?)
                ),
                Expression.Property(Expression.Constant(this), nameof(ActingTeamId))
            ),
            row
        );
        entity.HasQueryFilter(Tenancy.TeamFilter, filter);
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

    private static readonly ValueConverter<LegalDocument, string> LegalDocumentNames = new(
        document => document == LegalDocument.Terms ? "terms" : "privacy_policy",
        name => name == "terms" ? LegalDocument.Terms : LegalDocument.PrivacyPolicy
    );
}
