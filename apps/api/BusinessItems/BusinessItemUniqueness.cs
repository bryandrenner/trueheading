using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace B2cStarter.Api.BusinessItems;

/// <summary>
/// Which of an item's unique values, its canonical ID and its rank, another item in its
/// team, outside the trash, has already. The trash holds nothing unique. The team's unique
/// indexes are what decide, when two saves race.
/// </summary>
internal static class BusinessItemUniqueness
{
    /// <summary>
    /// The error of each value, a canonical ID, and a rank, if one's given, that an item in
    /// the team outside the trash, other than the one with the ID, has too.
    /// </summary>
    public static async Task<List<FieldError>> TakenAsync(
        ProductDbContext database,
        string canonicalId,
        int? rank,
        Guid? exceptId,
        CancellationToken cancellationToken
    )
    {
        // Only a rank that's given, since EF would compare a missing one with `IS NULL`,
        // and drafts without a rank don't collide.
        var others = await database
            .BusinessItems.AsNoTracking()
            .Where(i => i.Id != exceptId && i.DeletedAt == null)
            .Where(i => i.CanonicalId == canonicalId || (rank != null && i.Rank == rank))
            .Select(i => new { i.CanonicalId, i.Rank })
            .ToListAsync(cancellationToken);

        var taken = new List<FieldError>();
        if (
            others.Any(other =>
                string.Equals(other.CanonicalId, canonicalId, StringComparison.OrdinalIgnoreCase)
            )
        )
        {
            taken.Add(TakenError(BusinessItemFields.CanonicalIdField));
        }

        if (rank is not null && others.Any(other => other.Rank == rank))
        {
            taken.Add(TakenError(BusinessItemFields.RankField));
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
    public static FieldError TakenError(string field) =>
        new(
            field,
            BusinessItemErrorCodes.Taken,
            field == BusinessItemFields.CanonicalIdField
                ? "Another item in your team has this canonical ID."
                : "Another item in your team has this rank."
        );
}
