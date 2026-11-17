namespace B2cStarter.Database;

/// <summary>
/// The tenant: a group of users who share data, through their memberships. Each user
/// has a personal team, created with them, which no screen shows or names.
/// </summary>
public sealed class Team
{
    public Guid Id { get; init; }

    public required DateTimeOffset CreatedAt { get; init; }

    public ICollection<Membership> Memberships { get; init; } = [];
}
