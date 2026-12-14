using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Access;

/// <summary>
/// Where a joined user acts: the one place that resolves the team a request acts in, and
/// the caller's membership in it, and sets that team for the database.
/// </summary>
internal sealed class Members(ProductDbContext database)
{
    /// <summary>
    /// Finds the user's membership in the team they act in, and acts in that team, as the
    /// user, for the rest of the database's current transaction. Until team switching
    /// exists, that's their personal team, whose membership is their first, since
    /// joining creates it with them.
    /// </summary>
    /// <exception cref="InvalidOperationException">No transaction is open.</exception>
    public async Task<Membership> ActAsync(User user, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(user);

        // As the user, in no team yet, the database admits only their own memberships.
        await database.ActAsync(user.Id, teamId: null, cancellationToken);

        // Across teams, since the team is what this finds.
        var membership =
            await database
                .Memberships.IgnoreQueryFilters([Tenancy.TeamFilter])
                .AsNoTracking()
                .Where(m => m.UserId == user.Id)
                .OrderBy(m => m.CreatedAt)
                .ThenBy(m => m.Id)
                .FirstOrDefaultAsync(cancellationToken)
            ?? throw new InvalidOperationException(
                "The user has no membership, though joining creates one with them."
            );

        await database.ActAsync(user.Id, membership.TeamId, cancellationToken);

        return membership;
    }
}
