using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Access;

/// <summary>
/// Where a joined user acts: the one place that resolves the team a request acts in, and
/// the caller's membership in it.
/// </summary>
public sealed class Members(ProductDbContext database)
{
    /// <summary>
    /// The user's membership in the team they act in. Until team switching exists, that's
    /// their personal team, whose membership is their first, since joining creates it with
    /// them.
    /// </summary>
    public async Task<Membership> FindActingAsync(User user, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(user);

        return await database
                .Memberships.AsNoTracking()
                .Where(m => m.UserId == user.Id)
                .OrderBy(m => m.CreatedAt)
                .ThenBy(m => m.Id)
                .FirstOrDefaultAsync(cancellationToken)
            ?? throw new InvalidOperationException(
                "The user has no membership, though joining creates one with them."
            );
    }
}
