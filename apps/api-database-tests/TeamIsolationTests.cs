using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// That each team's data is isolated twice: by the query filters, and by row-level
/// security, which still holds for a query with the filters off, as the API's role runs
/// it. Two teams each have an owner, and Ada is also a viewer in Grace's team.
/// </summary>
public sealed class TeamIsolationTests(ApiDatabaseServer server) : IAsyncLifetime
{
    private static readonly DateTimeOffset Now = new(2026, 11, 17, 12, 0, 0, TimeSpan.Zero);

    // A millisecond apart, so that ordering by ID is ordering as listed here.
    private static readonly Guid AdaId = IdAt(1);
    private static readonly Guid GraceId = IdAt(2);
    private static readonly Guid AdasTeamId = IdAt(3);
    private static readonly Guid GracesTeamId = IdAt(4);
    private static readonly Guid AdasOwnership = IdAt(5);
    private static readonly Guid GracesOwnership = IdAt(6);
    private static readonly Guid AdaInGracesTeam = IdAt(7);

    private readonly ApiDatabaseFixture _database = new(server);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        await _database.InitializeAsync();

        await using var context = _database.NewContext();
        context.Users.AddRange(UserOf(AdaId, "ada"), UserOf(GraceId, "grace"));
        context.Teams.AddRange(
            new Team { Id = AdasTeamId, CreatedAt = Now },
            new Team { Id = GracesTeamId, CreatedAt = Now }
        );
        context.Memberships.AddRange(
            MembershipOf(AdasOwnership, AdasTeamId, AdaId, TeamRole.Owner),
            MembershipOf(GracesOwnership, GracesTeamId, GraceId, TeamRole.Owner),
            MembershipOf(AdaInGracesTeam, GracesTeamId, AdaId, TeamRole.Viewer)
        );
        await context.SaveChangesAsync(CancellationToken);
    }

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    // So that a table made by a migration's own SQL, which the model doesn't know, can't
    // hold a team's rows without isolating them either.
    [Fact]
    public async Task EveryTable_IsTeamOwned_OrOnTheTeamIndependentAllowlist()
    {
        await using var context = _database.NewContext();

        var tables = await context
            .Database.SqlQuery<string>(
                $"""
                SELECT t.tablename AS "Value"
                FROM pg_tables t
                WHERE t.schemaname = 'public'
                    AND t.tablename <> {Tenancy.TeamsTable}
                    AND NOT EXISTS (
                        SELECT FROM information_schema.columns c
                        WHERE c.table_schema = 'public' AND c.table_name = t.tablename
                            AND c.column_name = 'team_id' AND c.is_nullable = 'NO'
                    )
                """
            )
            .ToListAsync(CancellationToken);

        Assert.NotEmpty(tables);
        Assert.All(
            tables,
            table =>
                Assert.True(
                    Tenancy.TeamIndependentTables.ContainsKey(table),
                    $"{table} has no non-null team_id, and isn't on Tenancy.TeamIndependentTables."
                )
        );
    }

    [Fact]
    public async Task EveryTeamOwnedTable_HasRowLevelSecurity_AndAPolicy()
    {
        await using var context = _database.NewContext();

        var unprotected = await context
            .Database.SqlQuery<string>(
                $"""
                SELECT c.relname AS "Value"
                FROM pg_class c
                JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relkind = 'r'
                    AND (
                        c.relname = {Tenancy.TeamsTable}
                        OR EXISTS (
                            SELECT FROM information_schema.columns col
                            WHERE col.table_schema = 'public' AND col.table_name = c.relname
                                AND col.column_name = 'team_id'
                        )
                    )
                    AND (
                        NOT c.relrowsecurity
                        OR NOT EXISTS (
                            SELECT FROM pg_policies p
                            WHERE p.schemaname = 'public' AND p.tablename = c.relname
                        )
                    )
                """
            )
            .ToListAsync(CancellationToken);

        Assert.Empty(unprotected);
    }

    [Fact]
    public async Task QueryFilters_LimitEachQuery_ToTheTeamActedIn()
    {
        // As the owner, so that only the filters keep the teams apart.
        await using var context = _database.NewContext();
        await using var transaction = await context.Database.BeginTransactionAsync(
            CancellationToken
        );
        await context.ActAsync(AdaId, AdasTeamId, CancellationToken);

        Assert.Equal([AdasTeamId], await TeamIdsAsync(context.Teams));
        Assert.Equal([AdasOwnership], await MembershipIdsAsync(context.Memberships));
    }

    [Fact]
    public async Task QueryFilters_WithNoTeam_FindNothing()
    {
        await using var context = _database.NewContext();

        Assert.Empty(await TeamIdsAsync(context.Teams));
        Assert.Empty(await MembershipIdsAsync(context.Memberships));
    }

    [Fact]
    public async Task RowLevelSecurity_WithTheFiltersOff_AdmitsOnlyTheTeamSetForTheTransaction()
    {
        await using var context = _database.NewApiContext();
        await using var transaction = await context.Database.BeginTransactionAsync(
            CancellationToken
        );
        await context.ActAsync(GraceId, GracesTeamId, CancellationToken);

        Assert.Equal([GracesTeamId], await TeamIdsAsync(WithoutFilters(context.Teams)));
        Assert.Equal(
            [GracesOwnership, AdaInGracesTeam],
            await MembershipIdsAsync(WithoutFilters(context.Memberships))
        );

        await context.ActAsync(AdaId, AdasTeamId, CancellationToken);

        Assert.Equal([AdasTeamId], await TeamIdsAsync(WithoutFilters(context.Teams)));
        // Ada's own membership in Grace's team too, but not Grace's.
        Assert.Equal(
            [AdasOwnership, AdaInGracesTeam],
            await MembershipIdsAsync(WithoutFilters(context.Memberships))
        );
    }

    [Fact]
    public async Task RowLevelSecurity_WithNoTeamSet_AdmitsNoTeamsRows()
    {
        await using var context = _database.NewApiContext();

        Assert.Empty(await TeamIdsAsync(WithoutFilters(context.Teams)));
        Assert.Empty(await MembershipIdsAsync(WithoutFilters(context.Memberships)));
    }

    // So that a pooled connection can't carry one request's team into another's.
    [Fact]
    public async Task RowLevelSecurity_AfterTheTransaction_AdmitsNoTeamsRows()
    {
        await using var context = _database.NewApiContext();
        await using (
            var transaction = await context.Database.BeginTransactionAsync(CancellationToken)
        )
        {
            await context.ActAsync(AdaId, AdasTeamId, CancellationToken);
            await transaction.CommitAsync(CancellationToken);
        }

        await context.Database.OpenConnectionAsync(CancellationToken);
        Assert.Empty(await TeamIdsAsync(WithoutFilters(context.Teams)));
        Assert.Empty(await MembershipIdsAsync(WithoutFilters(context.Memberships)));
    }

    // As the API finds the team that a user acts in.
    [Fact]
    public async Task RowLevelSecurity_WithOnlyAUserSet_AdmitsOnlyTheirOwnMemberships()
    {
        await using var context = _database.NewApiContext();
        await using var transaction = await context.Database.BeginTransactionAsync(
            CancellationToken
        );
        await context.ActAsync(AdaId, teamId: null, CancellationToken);

        Assert.Empty(await TeamIdsAsync(WithoutFilters(context.Teams)));
        Assert.Equal(
            [AdasOwnership, AdaInGracesTeam],
            await MembershipIdsAsync(WithoutFilters(context.Memberships))
        );
    }

    [Fact]
    public async Task RowLevelSecurity_RefusesARow_ForAnotherTeam()
    {
        await using var context = _database.NewApiContext();
        await using var transaction = await context.Database.BeginTransactionAsync(
            CancellationToken
        );
        await context.ActAsync(AdaId, AdasTeamId, CancellationToken);
        context.Memberships.Add(MembershipOf(IdAt(8), GracesTeamId, AdaId, TeamRole.Owner));

        var error = await Assert.ThrowsAsync<DbUpdateException>(() =>
            context.SaveChangesAsync(CancellationToken)
        );

        Assert.Equal(
            PostgresErrorCodes.InsufficientPrivilege,
            Assert.IsType<PostgresException>(error.InnerException).SqlState
        );
    }

    [Fact]
    public async Task RowLevelSecurity_ChangesNothing_OfAnotherTeam()
    {
        await using (var context = _database.NewApiContext())
        await using (
            var transaction = await context.Database.BeginTransactionAsync(CancellationToken)
        )
        {
            await context.ActAsync(GraceId, GracesTeamId, CancellationToken);

            var changed = await WithoutFilters(context.Memberships)
                .Where(m => m.TeamId == AdasTeamId)
                .ExecuteUpdateAsync(
                    m => m.SetProperty(x => x.Role, TeamRole.Viewer),
                    CancellationToken
                );
            var deleted = await WithoutFilters(context.Teams)
                .Where(t => t.Id == AdasTeamId)
                .ExecuteDeleteAsync(CancellationToken);
            await transaction.CommitAsync(CancellationToken);

            Assert.Equal(0, changed);
            Assert.Equal(0, deleted);
        }

        await using var owner = _database.NewContext();
        var adasOwnership = await WithoutFilters(owner.Memberships)
            .SingleAsync(m => m.Id == AdasOwnership, CancellationToken);
        Assert.Equal(TeamRole.Owner, adasOwnership.Role);
    }

    // A child entity's too, whose rows the API reaches through its business item's ID, which
    // another team's subitems may name.
    [Fact]
    public async Task RowLevelSecurity_WithTheFiltersOff_AdmitsOnlyTheTeamsSubitems()
    {
        var adasSubitem = IdAt(10);
        var gracesSubitem = IdAt(11);
        await using (var owner = _database.NewContext())
        {
            var adasItem = BusinessItemOf(IdAt(8), AdasTeamId, AdaId);
            var gracesItem = BusinessItemOf(IdAt(9), GracesTeamId, GraceId);
            owner.BusinessItems.AddRange(adasItem, gracesItem);
            owner.Subitems.AddRange(
                SubitemOf(adasSubitem, adasItem, AdaId),
                SubitemOf(gracesSubitem, gracesItem, GraceId)
            );
            await owner.SaveChangesAsync(CancellationToken);
        }

        await using var context = _database.NewApiContext();
        await using var transaction = await context.Database.BeginTransactionAsync(
            CancellationToken
        );
        await context.ActAsync(GraceId, GracesTeamId, CancellationToken);

        Assert.Equal(
            [gracesSubitem],
            await WithoutFilters(context.Subitems)
                .OrderBy(s => s.Id)
                .Select(s => s.Id)
                .ToListAsync(CancellationToken)
        );
    }

    // By the filter's name, as code that turns it off must.
    private static IQueryable<T> WithoutFilters<T>(IQueryable<T> rows)
        where T : class => rows.IgnoreQueryFilters([Tenancy.TeamFilter]);

    private static Task<List<Guid>> TeamIdsAsync(IQueryable<Team> teams) =>
        teams.OrderBy(t => t.Id).Select(t => t.Id).ToListAsync(CancellationToken);

    private static Task<List<Guid>> MembershipIdsAsync(IQueryable<Membership> memberships) =>
        memberships.OrderBy(m => m.Id).Select(m => m.Id).ToListAsync(CancellationToken);

    private static BusinessItem BusinessItemOf(Guid id, Guid teamId, Guid userId) =>
        BusinessItem.Create(
            id,
            teamId,
            BusinessItemContent.Parse(
                new BusinessItemFields("widget", null, null, null, null, null, null, null, true)
            ),
            new BusinessItemWrite(Now, userId, null)
        );

    private static Subitem SubitemOf(Guid id, BusinessItem businessItem, Guid userId) =>
        Subitem.Create(
            id,
            businessItem,
            SubitemContent.Parse(new SubitemFields("march", "March", "2027-03", Draft: false)),
            new SubitemWrite(Now, userId, null)
        );

    private static Guid IdAt(int millisecond) =>
        Guid.CreateVersion7(Now.AddMilliseconds(millisecond));

    private static User UserOf(Guid id, string subject) =>
        new()
        {
            Id = id,
            Subject = subject,
            DisplayName = subject,
            AttestedMinimumAge = 18,
            AgeAttestedAt = Now,
            JoinedAt = Now,
        };

    private static Membership MembershipOf(Guid id, Guid teamId, Guid userId, TeamRole role) =>
        new()
        {
            Id = id,
            TeamId = teamId,
            UserId = userId,
            Role = role,
            CreatedAt = Now,
        };
}
