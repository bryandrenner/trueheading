using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace B2cStarter.Api.Subitems;

/// <summary>
/// Which of a finished subitem's unique values, its canonical ID and its month, another of
/// its business item's finished subitems outside the trash has already. Another business
/// item's subitems don't count, and drafts and the trash hold nothing unique. The unique
/// indexes are what decide, when two saves race.
/// </summary>
internal static class SubitemUniqueness
{
    /// <summary>
    /// The error of each of a finished subitem's values, its canonical ID and its month,
    /// that another finished subitem of the business item outside the trash has too, other
    /// than the one with <paramref name="exceptId"/>, which is the subitem itself, when
    /// it's changed, or none, for a draft, which takes any value.
    /// </summary>
    public static async Task<List<FieldError>> TakenAsync(
        ProductDbContext database,
        Guid businessItemId,
        SubitemContent content,
        Guid? exceptId,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(database);
        ArgumentNullException.ThrowIfNull(content);
        // A finished subitem has both, as `SubitemContent` makes sure.
        if (content is not { IsDraft: false, CanonicalId: { } canonicalId, Month: { } month })
        {
            return [];
        }

        var others = await database
            .Subitems.AsNoTracking()
            .Where(s => s.BusinessItemId == businessItemId && !s.IsDraft && s.DeletedAt == null)
            .Where(s => s.Id != exceptId)
            .Where(s => s.CanonicalId == canonicalId || s.Month == month)
            .Select(s => new { s.CanonicalId, s.Month })
            .ToListAsync(cancellationToken);

        var taken = new List<FieldError>();
        if (
            others.Any(other =>
                string.Equals(other.CanonicalId, canonicalId, StringComparison.OrdinalIgnoreCase)
            )
        )
        {
            taken.Add(TakenError(SubitemFields.CanonicalIdField));
        }

        if (others.Any(other => other.Month == month))
        {
            taken.Add(TakenError(SubitemFields.MonthField));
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
                ConstraintName: SubitemIndexes.BusinessItemCanonicalId,
            } => SubitemFields.CanonicalIdField,
            PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: SubitemIndexes.BusinessItemMonth,
            } => SubitemFields.MonthField,
            _ => null,
        };

    /// <summary>The error of a field whose value another subitem has.</summary>
    public static FieldError TakenError(string field) =>
        new(
            field,
            SubitemErrorCodes.Taken,
            field == SubitemFields.CanonicalIdField
                ? "Another subitem of this business item has this canonical ID."
                : "Another subitem of this business item has this month."
        );
}
