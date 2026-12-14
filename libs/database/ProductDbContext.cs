using System.Linq.Expressions;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Migrations;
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

    // Names each column, key, foreign key, and index as PostgreSQL's own names are, in
    // lowercase with underscores, such as `team_id`, so that a query needn't quote them.
    // Here, rather than where each host configures the context, so that the DB migrator,
    // the API, and `dotnet ef` all see the same names. Renaming a property renames its
    // column, as the migration for it shows.
    protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder) =>
        optionsBuilder
            .UseSnakeCaseNamingConvention()
            .ReplaceService<IHistoryRepository, ProductMigrationsHistory>();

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

        modelBuilder.Entity<DataProtectionKey>(entity =>
        {
            entity.ToTable("data_protection_keys");
        });

        modelBuilder.Entity<User>(user =>
        {
            user.ToTable("users");
            user.Property(u => u.Id).ValueGeneratedNever();
            user.Property(u => u.Subject).HasMaxLength(User.SubjectMaxLength);
            user.Property(u => u.DisplayName).HasMaxLength(User.DisplayNameMaxLength);

            // How each call finds its user, and what makes joining twice create nothing.
            user.HasIndex(u => u.Subject).IsUnique();
        });

        modelBuilder.Entity<Team>(team =>
        {
            team.ToTable("teams");
            team.Property(t => t.Id).ValueGeneratedNever();

            // A team is its own tenant, so it's limited by its own ID.
            team.HasQueryFilter(Tenancy.TeamFilter, t => t.Id == ActingTeamId);
        });

        modelBuilder.Entity<Membership>(membership =>
        {
            membership.ToTable("memberships");
            membership.Property(m => m.Id).ValueGeneratedNever();
            membership.Property(m => m.Role).HasMaxLength(16).HasConversion(TeamRoleNames);

            membership
                .HasOne(m => m.Team)
                .WithMany(t => t.Memberships)
                .HasForeignKey(m => m.TeamId);
            membership
                .HasOne(m => m.User)
                .WithMany(u => u.Memberships)
                .HasForeignKey(m => m.UserId);

            // A user has one place in a team.
            membership.HasIndex(m => new { m.TeamId, m.UserId }).IsUnique();
            membership.HasIndex(m => m.UserId);
        });

        modelBuilder.Entity<LegalAcceptance>(acceptance =>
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
            item.Property(i => i.Id).ValueGeneratedNever();
            item.Property(i => i.CanonicalId)
                .HasMaxLength(BusinessItemContent.CanonicalIdMaxLength)
                .UseCollation(CaseInsensitiveCollation);
            item.Property(i => i.Name).HasMaxLength(BusinessItemContent.NameMaxLength);
            item.Property(i => i.Measure)
                .HasPrecision(
                    BusinessItemContent.MeasurePrecision,
                    BusinessItemContent.MeasureScale
                );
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
            item.HasIndex(i => new
            {
                i.TeamId,
                i.IsDraft,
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
