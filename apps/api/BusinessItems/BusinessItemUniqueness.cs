using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace B2cStarter.Api.BusinessItems;

/// <summary>
/// Which of a finished item's unique values, its canonical ID and its rank, another of its
/// team's finished items outside the trash has already. Drafts and the trash hold nothing
/// unique. The team's unique indexes are what decide, when two saves race.
/// </summary>
internal static class BusinessItemUniqueness
{
    /// <summary>
    /// The error of each of a finished item's values, its canonical ID and its rank, that
    /// another finished item in the team outside the trash, other than the one with the ID,
    /// has too, or none, for a draft.
    /// </summary>
    /// <param name="database">The team's items.</param>
    /// <param name="canonicalId">The item's canonical ID.</param>
    /// <param name="rank">The item's rank.</param>
    /// <param name="isDraft">Whether the item is a draft, which takes any value.</param>
    /// <param name="exceptId">The item's own ID, once it's saved.</param>
    /// <param name="cancellationToken">Cancels the query.</param>
    public static async Task<List<FieldError>> TakenAsync(
        ProductDbContext database,
        string? canonicalId,
        int? rank,
        bool isDraft,
        Guid? exceptId,
        CancellationToken cancellationToken
    )
    {
        // A finished item has both, as `BusinessItemContent` makes sure.
        if (isDraft || canonicalId is null || rank is null)
        {
            return [];
        }

        var others = await database
            .BusinessItems.AsNoTracking()
            .Where(i => i.Id != exceptId && !i.IsDraft && i.DeletedAt == null)
            .Where(i => i.CanonicalId == canonicalId || i.Rank == rank)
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

        if (others.Any(other => other.Rank == rank))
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
                ? "Another finished item in your team has this canonical ID."
                : "Another finished item in your team has this rank."
        );
}
