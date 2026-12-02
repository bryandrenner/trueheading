using Item = B2cStarter.Database.BusinessItem;

namespace B2cStarter.Api.BusinessItems;

/// <summary>One field that a list is sorted by, and its direction.</summary>
/// <param name="Field">The field.</param>
/// <param name="IsDescending">Whether the greatest is first.</param>
public sealed record BusinessItemSort(BusinessItemSortField Field, bool IsDescending)
{
    private const char Separator = ',';
    private const char DescendingPrefix = '-';

    /// <summary>A list's order when the caller gives none.</summary>
    public const string Default = "canonicalId";

    /// <summary>
    /// The sorts in <paramref name="text"/>, the first deciding first, such as
    /// <c>-start,name</c>, where <c>-</c> is descending, and then by the ID, so that no two
    /// items tie. Nothing, if one isn't a field, or is there twice.
    /// </summary>
    public static IReadOnlyList<BusinessItemSort>? Parse(string text)
    {
        ArgumentNullException.ThrowIfNull(text);

        var sorts = new List<BusinessItemSort>();
        foreach (var part in text.Split(Separator))
        {
            var isDescending = part.StartsWith(DescendingPrefix);
            var field = BusinessItemSortField.Find(isDescending ? part[1..] : part);
            if (field is null || sorts.Any(sort => sort.Field == field))
            {
                return null;
            }

            sorts.Add(new BusinessItemSort(field, isDescending));
        }

        // In the last one's direction, so that reversing every sort reverses the list, and
        // one index serves both.
        sorts.Add(new BusinessItemSort(BusinessItemSortField.Id, sorts[^1].IsDescending));
        return sorts;
    }

    /// <summary>The items, in the order of the sorts.</summary>
    public static IQueryable<Item> Order(
        IQueryable<Item> items,
        IReadOnlyList<BusinessItemSort> sorts
    )
    {
        ArgumentNullException.ThrowIfNull(items);
        ArgumentNullException.ThrowIfNull(sorts);

        IOrderedQueryable<Item>? ordered = null;
        foreach (var (field, isDescending) in sorts)
        {
            ordered = field.Order(items, ordered, isDescending);
        }

        return ordered ?? items;
    }

    public override string ToString() => (IsDescending ? "-" : "") + Field.Name;
}
