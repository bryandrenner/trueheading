using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;

namespace B2cStarter.Database.Tests;

/// <summary>
/// What the model says about each team's data. The API's database tests show that the
/// database keeps it apart too, in <c>apps/api-database-tests</c>.
/// </summary>
public sealed class TenancyTests
{
    // So that a new table can't hold a team's rows without isolating them.
    [Fact]
    public void EveryEntity_IsTeamOwned_OrOnTheTeamIndependentAllowlist()
    {
        using var context = new ProductDbContextFactory().CreateDbContext([]);

        Assert.All(
            context.Model.GetEntityTypes(),
            entity =>
                Assert.True(
                    IsTeamOwned(entity)
                        || Tenancy.TeamIndependentTables.ContainsKey(entity.GetTableName()!),
                    $"{entity.ClrType.Name} neither implements ITeamOwned, with a team_id, nor "
                        + "has its table on Tenancy.TeamIndependentTables."
                )
        );
    }

    [Fact]
    public void EveryTeamOwnedEntity_HasTheTeamFilter()
    {
        using var context = new ProductDbContextFactory().CreateDbContext([]);

        var teamOwned = context.Model.GetEntityTypes().Where(IsTeamOwned).ToList();

        Assert.Contains(teamOwned, entity => entity.ClrType == typeof(Team));
        Assert.Contains(teamOwned, entity => entity.ClrType == typeof(Membership));
        Assert.All(
            teamOwned,
            entity =>
                Assert.True(
                    entity.FindDeclaredQueryFilter(Tenancy.TeamFilter) is not null,
                    $"{entity.ClrType.Name} has no '{Tenancy.TeamFilter}' query filter."
                )
        );
    }

    [Fact]
    public void EveryTeamId_IsANonNullColumnNamedTeamId()
    {
        using var context = new ProductDbContextFactory().CreateDbContext([]);

        var teamIds = context
            .Model.GetEntityTypes()
            .Where(entity => entity.ClrType.IsAssignableTo(typeof(ITeamOwned)))
            .Select(entity => entity.FindProperty(nameof(ITeamOwned.TeamId))!)
            .ToList();

        Assert.NotEmpty(teamIds);
        Assert.All(
            teamIds,
            teamId =>
            {
                Assert.Equal("team_id", teamId.GetColumnName());
                Assert.False(teamId.IsNullable);
            }
        );
    }

    // So that no team-independent table can be added with a null team_id instead.
    [Fact]
    public void TeamIndependentEntities_HaveNoTeamId()
    {
        using var context = new ProductDbContextFactory().CreateDbContext([]);

        Assert.All(
            context
                .Model.GetEntityTypes()
                .Where(entity => Tenancy.TeamIndependentTables.ContainsKey(entity.GetTableName()!)),
            entity =>
                Assert.DoesNotContain(
                    entity.GetProperties(),
                    property => property.GetColumnName() == "team_id"
                )
        );
    }

    [Fact]
    public async Task Act_OutsideATransaction_IsABug()
    {
        await using var context = new ProductDbContextFactory().CreateDbContext([]);

        var error = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            context.ActAsync(Guid.Empty, Guid.Empty, TestContext.Current.CancellationToken)
        );

        Assert.Contains("transaction", error.Message, StringComparison.Ordinal);
        Assert.Null(context.ActingTeamId);
    }

    private static bool IsTeamOwned(IEntityType entity) =>
        entity.ClrType.IsAssignableTo(typeof(ITeamOwned))
        || entity.GetTableName() == Tenancy.TeamsTable;
}
