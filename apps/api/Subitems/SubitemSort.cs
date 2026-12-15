using B2cStarter.Api.Paging;
using B2cStarter.Database;

namespace B2cStarter.Api.Subitems;

/// <summary>
/// What a list of a business item's subitems can be sorted by: only what the web client's
/// pages list them by, each over an index that begins with the business item.
/// </summary>
internal static class SubitemSort
{
    /// <summary>A list's order when the caller gives none.</summary>
    public const string Default = SubitemFields.MonthField;

    /// <summary>The name of the field that says when a subitem was last changed.</summary>
    public const string UpdatedAtName = "updatedAt";

    /// <summary>The name of the field that says when a subitem was moved to the trash.</summary>
    public const string DeletedAtName = "deletedAt";

    private static readonly SortField<Subitem> Id = new SortField<Subitem, Guid>(
        "id",
        subitem => subitem.Id
    );

    private static readonly SortField<Subitem>[] Fields =
    [
        // How the business item's page lists its finished subitems, over the unique index
        // of their months.
        new SortField<Subitem, DateOnly?>(SubitemFields.MonthField, subitem => subitem.Month),
        // How the drafts are listed, with the latest changed first.
        new SortField<Subitem, DateTimeOffset>(UpdatedAtName, subitem => subitem.UpdatedAt),
        // How the trash is listed, with the latest deleted first.
        new SortField<Subitem, DateTimeOffset?>(DeletedAtName, subitem => subitem.DeletedAt),
    ];

    /// <summary>
    /// The sorts in <paramref name="text"/>, and then by the ID, or nothing, if one isn't a
    /// field, or is there twice.
    /// </summary>
    public static IReadOnlyList<Sort<Subitem>>? Parse(string text) => Sort.Parse(text, Fields, Id);
}
