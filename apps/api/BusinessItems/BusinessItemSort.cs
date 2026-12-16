using B2cStarter.Api.Paging;
using B2cStarter.Database;

namespace B2cStarter.Api.BusinessItems;

/// <summary>What a list of BusinessItems can be sorted by.</summary>
internal static class BusinessItemSort
{
    /// <summary>A list's order when the caller gives none.</summary>
    public const string Default = BusinessItemFields.CanonicalIdField;

    /// <summary>The name of the field that says when an item was added.</summary>
    public const string CreatedAtName = "createdAt";

    /// <summary>The name of the field that says when an item was last changed.</summary>
    public const string UpdatedAtName = "updatedAt";

    /// <summary>The name of the field that says when an item was moved to the trash.</summary>
    public const string DeletedAtName = "deletedAt";

    private static readonly SortField<BusinessItem> Id = new SortField<BusinessItem, Guid>(
        "id",
        item => item.Id
    );

    private static readonly SortField<BusinessItem>[] Fields =
    [
        new SortField<BusinessItem, string?>(
            BusinessItemFields.CanonicalIdField,
            item => item.CanonicalId
        ),
        new SortField<BusinessItem, string?>(BusinessItemFields.NameField, item => item.Name),
        new SortField<BusinessItem, DateTimeOffset?>(
            BusinessItemFields.StartField,
            item => item.StartsAt
        ),
        new SortField<BusinessItem, DateTimeOffset?>(
            BusinessItemFields.EndField,
            item => item.EndsAt
        ),
        new SortField<BusinessItem, decimal?>(
            BusinessItemFields.MeasureField,
            item => item.Measure
        ),
        new SortField<BusinessItem, int?>(BusinessItemFields.RankField, item => item.Rank),
        new SortField<BusinessItem, BusinessItemTier?>(
            BusinessItemFields.TierField,
            item => item.Tier,
            [BusinessItemTier.A, BusinessItemTier.B, BusinessItemTier.C]
        ),
        new SortField<BusinessItem, DateTimeOffset>(CreatedAtName, item => item.CreatedAt),
        // How the drafts are listed, with the latest changed first. Nothing sorts by
        // whether an item is a draft, since a list outside the trash has only drafts, or
        // only finished items.
        new SortField<BusinessItem, DateTimeOffset>(UpdatedAtName, item => item.UpdatedAt),
        new SortField<BusinessItem, DateTimeOffset?>(DeletedAtName, item => item.DeletedAt),
    ];

    /// <summary>
    /// The sorts in <paramref name="text"/>, and then by the ID, or nothing, if one isn't a
    /// field, or is there twice.
    /// </summary>
    public static IReadOnlyList<Sort<BusinessItem>>? Parse(string text) =>
        Sort.Parse(text, Fields, Id);
}
