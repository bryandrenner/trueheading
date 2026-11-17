namespace B2cStarter.Database;

/// <summary>
/// A row that belongs to one team, the tenant, whose data no other team may see. Its
/// table has a non-null <c>team_id</c>, which each insert takes from the team that the
/// request acts in, never from the request. <see cref="ProductDbContext"/> gives each
/// such entity the <see cref="Tenancy.TeamFilter"/> query filter, and its migration gives
/// its table a row-level security policy, as <c>IsolateTeams</c> does for memberships.
/// </summary>
public interface ITeamOwned
{
    Guid TeamId { get; }
}

/// <summary>
/// How each team's data is kept from every other team's, twice: by EF Core's
/// <see cref="TeamFilter"/> query filter, and by row-level security, which admits the
/// API's role only to the rows of the team set for the transaction, through
/// <see cref="ProductDbContext.ActAsync"/>.
/// </summary>
public static class Tenancy
{
    /// <summary>
    /// The name of the query filter that limits each query on a team-owned entity to the
    /// team the context acts in. Turning it off takes
    /// <c>IgnoreQueryFilters([Tenancy.TeamFilter])</c>, which a review should question.
    /// </summary>
    public const string TeamFilter = "team";

    /// <summary>
    /// The table that's a team-owned table without a <c>team_id</c>: a team is its own
    /// tenant, so its filter and its policy compare its own ID.
    /// </summary>
    public const string TeamsTable = "teams";

    /// <summary>
    /// Each table whose rows belong to no team, and so have no <c>team_id</c> column, nor
    /// a null one, with why. Any other table must be team-owned, which a test enforces.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, string> TeamIndependentTables =
        new Dictionary<string, string>
        {
            ["__EFMigrationsHistory"] = "The DB migrator's record of the migrations it applied.",
            ["data_protection_keys"] = "The hosts' keys, which protect every team's cookies.",
            ["users"] = "A user is a person, who can belong to several teams.",
            ["legal_acceptances"] = "What a user accepted, which is the user's, as the user is.",
        };
}
