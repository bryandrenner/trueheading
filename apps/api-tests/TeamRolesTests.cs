using B2cStarter.Api.Access;
using B2cStarter.Database;

namespace B2cStarter.Api.Tests;

/// <summary>Team roles, as levels: viewer &lt; member &lt; owner.</summary>
public sealed class TeamRolesTests
{
    public static TheoryData<TeamRole, TeamRole, bool> Comparisons =>
        new()
        {
            { TeamRole.Viewer, TeamRole.Viewer, true },
            { TeamRole.Viewer, TeamRole.Member, false },
            { TeamRole.Viewer, TeamRole.Owner, false },
            { TeamRole.Member, TeamRole.Viewer, true },
            { TeamRole.Member, TeamRole.Member, true },
            { TeamRole.Member, TeamRole.Owner, false },
            { TeamRole.Owner, TeamRole.Viewer, true },
            { TeamRole.Owner, TeamRole.Member, true },
            { TeamRole.Owner, TeamRole.Owner, true },
        };

    [Theory]
    [MemberData(nameof(Comparisons))]
    public void IsAtLeast_ComparesLevels(TeamRole role, TeamRole minimum, bool expected) =>
        Assert.Equal(expected, TeamRoles.IsAtLeast(role, minimum));

    [Fact]
    public void Level_RisesFromViewer_ToMember_ToOwner()
    {
        Assert.True(TeamRoles.Level(TeamRole.Viewer) < TeamRoles.Level(TeamRole.Member));
        Assert.True(TeamRoles.Level(TeamRole.Member) < TeamRoles.Level(TeamRole.Owner));
    }

    [Fact]
    public void Level_OfAValueThatsNoRole_IsABug() =>
        Assert.Throws<ArgumentOutOfRangeException>(() => TeamRoles.Level((TeamRole)99));
}
