using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace B2cStarter.Api.BusinessItems;

/// <summary>
/// Which of an item's unique values, its canonical ID and its rank, another item in its
/// team has already. The team's unique indexes are what decide, when two saves race.
/// </summary>
internal static class BusinessItemUniqueness
{
    /// <summary>
    /// The error of each value in the content that an item in the team, other than the one
    /// with the ID, has too.
    /// </summary>
    public static async Task<List<FieldError>> TakenAsync(
        ProductDbContext database,
        BusinessItemContent content,
        Guid? exceptId,
        CancellationToken cancellationToken
    )
    {
        // Only a rank that's given, since EF would compare a missing one with `IS NULL`,
        // and drafts without a rank don't collide.
        var rank = content.Rank;
        var others = await database
            .BusinessItems.AsNoTracking()
            .Where(i => i.Id != exceptId)
            .Where(i => i.CanonicalId == content.CanonicalId || (rank != null && i.Rank == rank))
            .Select(i => new
            {
                i.CanonicalId,
                i.Rank,
                i.DeletedAt,
            })
            .ToListAsync(cancellationToken);

        var taken = new List<FieldError>();
        var withCanonicalId = others.FirstOrDefault(other =>
            string.Equals(
                other.CanonicalId,
                content.CanonicalId,
                StringComparison.OrdinalIgnoreCase
            )
        );
        if (withCanonicalId is not null)
        {
            taken.Add(
                TakenError(
                    BusinessItemFields.CanonicalIdField,
                    withCanonicalId.DeletedAt is not null
                )
            );
        }

        var withRank = rank is null ? null : others.FirstOrDefault(other => other.Rank == rank);
        if (withRank is not null)
        {
            taken.Add(TakenError(BusinessItemFields.RankField, withRank.DeletedAt is not null));
        }

        return taken;
    }

    /// <summary>The field whose unique index refused the save, if one did.</summary>
    public static string? TakenBy(DbUpdateException exception) =>
        exception.InnerException switch
        {
            PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: BusinessItemIndexes.TeamCanonicalId,
            } => BusinessItemFields.CanonicalIdField,
            PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: BusinessItemIndexes.TeamRank,
            } => BusinessItemFields.RankField,
            _ => null,
        };

    /// <summary>The error of a field whose value another item has.</summary>
    /// <param name="field">The field.</param>
    /// <param name="isInTrash">
    /// Whether that item is in the trash. When a unique index decides, it isn't known, so
    /// it's as if it isn't.
    /// </param>
    public static FieldError TakenError(string field, bool isInTrash = false) =>
        (field == BusinessItemFields.CanonicalIdField, isInTrash) switch
        {
            (true, false) => new(
                field,
                BusinessItemErrorCodes.Taken,
                "Another item in your team has this canonical ID."
            ),
            (false, false) => new(
                field,
                BusinessItemErrorCodes.Taken,
                "Another item in your team has this rank."
            ),
            (true, true) => new(
                field,
                BusinessItemErrorCodes.TakenInTrash,
                "An item in your team's trash has this canonical ID. Restore it, or choose another."
            ),
            (false, true) => new(
                field,
                BusinessItemErrorCodes.TakenInTrash,
                "An item in your team's trash has this rank. Restore it, or choose another."
            ),
        };
}
