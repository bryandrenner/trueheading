namespace B2cStarter.Api.BusinessItems;

/// <summary>One field that a list is sorted by, and its direction.</summary>
/// <param name="Field">The field.</param>
/// <param name="IsDescending">Whether the greatest is first.</param>
public sealed record Sort<TEntity>(SortField<TEntity> Field, bool IsDescending)
{
    public override string ToString() => (IsDescending ? Sort.DescendingPrefix : "") + Field.Name;
}

/// <summary>Reads what a client sorts a list by, and orders the list by it.</summary>
public static class Sort
{
    internal const string DescendingPrefix = "-";
    private const char Separator = ',';

    /// <summary>
    /// The sorts in <paramref name="text"/>, the first deciding first, such as
    /// <c>-start,name</c>, where <c>-</c> is descending, and then by the tiebreaker.
    /// Nothing, if one isn't a field, or is there twice.
    /// </summary>
    /// <param name="text">What the client asked for.</param>
    /// <param name="fields">Each field that the list can be sorted by.</param>
    /// <param name="tiebreaker">
    /// A field that no two entities share, such as the ID, so that none tie. A client
    /// doesn't name it.
    /// </param>
    public static IReadOnlyList<Sort<TEntity>>? Parse<TEntity>(
        string text,
        IReadOnlyCollection<SortField<TEntity>> fields,
        SortField<TEntity> tiebreaker
    )
    {
        ArgumentNullException.ThrowIfNull(text);

        var sorts = new List<Sort<TEntity>>();
        foreach (var part in text.Split(Separator))
        {
            var isDescending = part.StartsWith(DescendingPrefix, StringComparison.Ordinal);
            var name = isDescending ? part[DescendingPrefix.Length..] : part;
            var field = fields.FirstOrDefault(field => field.Name == name);
            if (field is null || sorts.Any(sort => sort.Field == field))
            {
                return null;
            }

            sorts.Add(new Sort<TEntity>(field, isDescending));
        }

        // In the last one's direction, so that reversing every sort reverses the list, and
        // one index serves both.
        sorts.Add(new Sort<TEntity>(tiebreaker, sorts[^1].IsDescending));
        return sorts;
    }

    /// <summary>The entities, in the order of the sorts.</summary>
    public static IQueryable<TEntity> Order<TEntity>(
        IQueryable<TEntity> entities,
        IReadOnlyList<Sort<TEntity>> sorts
    )
    {
        ArgumentNullException.ThrowIfNull(entities);
        ArgumentNullException.ThrowIfNull(sorts);

        IOrderedQueryable<TEntity>? ordered = null;
        foreach (var (field, isDescending) in sorts)
        {
            ordered = field.Order(entities, ordered, isDescending);
        }

        return ordered ?? entities;
    }
}
