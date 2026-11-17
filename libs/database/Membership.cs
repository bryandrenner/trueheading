namespace B2cStarter.Database;

/// <summary>A user's place in a team, with their role in it.</summary>
/// <remarks>
/// Team-owned, but a user can also see their own memberships in every team, so that the
/// API can find the team they act in, before any team is set.
/// </remarks>
public sealed class Membership : ITeamOwned
{
    public Guid Id { get; init; }

    public required Guid TeamId { get; init; }

    public required Guid UserId { get; init; }

    public required TeamRole Role { get; set; }

    public required DateTimeOffset CreatedAt { get; init; }

    public Team? Team { get; init; }

    public User? User { get; init; }
}

/// <summary>
/// A member's role in a team. Each can do everything the roles before it can: a viewer
/// views the team's data, a member also changes it, and an owner also manages the team.
/// </summary>
public enum TeamRole
{
    Viewer,
    Member,
    Owner,
}
