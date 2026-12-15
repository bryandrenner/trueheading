using System.Linq.Expressions;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Migrations;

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

    public DbSet<Subitem> Subitems => Set<Subitem>();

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

    // Each entity is configured beside it, in a class such as `BusinessItemConfiguration`,
    // which this finds. What's left here is what no such class can hold: the collation,
    // which is the database's rather than an entity's, and the team filters, which read
    // `ActingTeamId` from this context.
    //
    // Every ID is a UUIDv7, which the code that adds a row generates, with
    // `Guid.CreateVersion7`, from the injected clock, as the technical spec says. So each
    // class but the data protection keys' tells EF Core never to generate one.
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

        modelBuilder.ApplyConfigurationsFromAssembly(typeof(ProductDbContext).Assembly);

        // A team is its own tenant, so it's limited by its own ID.
        modelBuilder
            .Entity<Team>()
            .HasQueryFilter(Tenancy.TeamFilter, team => team.Id == ActingTeamId);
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
}
