using B2cStarter.Database;

namespace B2cStarter.Api.Access;

/// <summary>
/// Team roles, as levels: viewer &lt; member &lt; owner. Each role can do everything the
/// roles below it can.
/// </summary>
internal static class TeamRoles
{
    /// <summary>A role's level, from viewer's, the lowest, at 0.</summary>
    // Explicit, rather than the enum's values, so that reordering the enum, or casting a
    // number to it, can't change what a role may do.
    public static int Level(TeamRole role) =>
        role switch
        {
            TeamRole.Viewer => 0,
            TeamRole.Member => 1,
            TeamRole.Owner => 2,
            _ => throw new ArgumentOutOfRangeException(nameof(role), role, "Not a team role."),
        };

    /// <summary>Whether <paramref name="role"/> can do everything <paramref name="minimum"/> can.</summary>
    public static bool IsAtLeast(TeamRole role, TeamRole minimum) => Level(role) >= Level(minimum);
}
