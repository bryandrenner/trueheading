using System.Diagnostics.CodeAnalysis;
using System.Linq.Expressions;
using System.Security.Cryptography;
using System.Text.Json;
using B2cStarter.Api.Paging;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Mvc;

namespace B2cStarter.Api.Subitems;

/// <summary>What a client asks a list of a business item's subitems for, before it's checked.</summary>
internal sealed class SubitemListRequest
{
    public const string CanonicalIdParameter = "canonicalId";
    public const string DraftParameter = "draft";
    public const string TrashedParameter = "trashed";
    public const string SortParameter = "sort";
    public const string LimitParameter = "limit";
    public const string CursorParameter = "cursor";

    [FromQuery(Name = CanonicalIdParameter)]
    public string? CanonicalId { get; init; }

    /// <summary>
    /// Whether to list drafts, rather than finished subitems. Left out, it lists finished
    /// subitems, outside the trash, and both, in the trash.
    /// </summary>
    [FromQuery(Name = DraftParameter)]
    public bool? Draft { get; init; }

    /// <summary>
    /// Whether to list the trash's subitems, rather than the others. Left out, it lists the
    /// others.
    /// </summary>
    [FromQuery(Name = TrashedParameter)]
    public bool? Trashed { get; init; }

    [FromQuery(Name = SortParameter)]
    public string? Sort { get; init; }

    [FromQuery(Name = LimitParameter)]
    public int? Limit { get; init; }

    [FromQuery(Name = CursorParameter)]
    public string? Cursor { get; init; }
}

/// <summary>
/// What a client asks a list of a business item's subitems for, once checked: its filters,
/// its order, and its page. Outside the trash, it lists the finished subitems, or the
/// drafts, but never both, since a subitem is found at another address while it's a draft.
/// The trash lists both, unless it's asked for one.
/// </summary>
/// <remarks>
/// It repeats <see cref="BusinessItems.BusinessItemListQuery"/>'s cursor and fingerprint,
/// rather than sharing them, until a third entity's list shows what every list needs.
/// </remarks>
internal sealed class SubitemListQuery
{
    // Part of the contract, so neither can be lowered, as a BusinessItem list's.
    public const int DefaultLimit = 25;
    public const int MaxLimit = 100;

    private Guid _businessItemId;
    private string? _canonicalId;
    private bool? _draft;
    private bool _trashed;
    private IReadOnlyList<Sort<Subitem>> _sorts = [];
    private Expression<Func<Subitem, bool>>? _isOnPage;

    private SubitemListQuery() { }

    /// <summary>The most subitems that the page has.</summary>
    public int Limit { get; private set; }

    /// <summary>The query of the business item's subitems, or every parameter's error.</summary>
    public static bool TryParse(
        Guid businessItemId,
        SubitemListRequest request,
        [NotNullWhen(true)] out SubitemListQuery? query,
        out IReadOnlyList<FieldError> errors
    )
    {
        ArgumentNullException.ThrowIfNull(request);

        var found = new List<FieldError>();
        var parsed = new SubitemListQuery
        {
            _businessItemId = businessItemId,
            Limit = ParseLimit(request.Limit, found),
            _canonicalId = request.CanonicalId?.Trim(),
            // Outside the trash, a list has only finished subitems, unless it's asked for
            // drafts, so that leaving it out is the same list as `false`.
            _draft = request.Trashed == true ? request.Draft : request.Draft ?? false,
            _trashed = request.Trashed ?? false,
            _sorts = ParseSort(request.Sort, found),
        };
        // A cursor belongs to a list, so it's read only for one that has no mistake.
        if (request.Cursor is { } cursor && found.Count == 0)
        {
            parsed._isOnPage = parsed.ParseCursor(cursor, found);
        }

        errors = found;
        query = found.Count == 0 ? parsed : null;
        return query is not null;
    }

    /// <summary>
    /// The business item's finished subitems, or its drafts, outside the trash, or those in
    /// its trash, that the filters match, after the cursor, in the list's order.
    /// </summary>
    public IQueryable<Subitem> ApplyTo(IQueryable<Subitem> subitems)
    {
        // The draft flag as a constant, rather than a parameter, and the finished subitems
        // as the unique indexes' filter is written, so that PostgreSQL reads them in order.
        // The trash lists both, unless it's asked for one.
        subitems = (_trashed, _draft) switch
        {
            (true, null) => subitems.Where(s =>
                s.BusinessItemId == _businessItemId && s.DeletedAt != null
            ),
            (true, true) => subitems.Where(s =>
                s.BusinessItemId == _businessItemId && s.IsDraft && s.DeletedAt != null
            ),
            (true, false) => subitems.Where(s =>
                s.BusinessItemId == _businessItemId && !s.IsDraft && s.DeletedAt != null
            ),
            (false, true) => subitems.Where(s =>
                s.BusinessItemId == _businessItemId && s.IsDraft && s.DeletedAt == null
            ),
            (false, _) => subitems.Where(s =>
                s.BusinessItemId == _businessItemId && !s.IsDraft && s.DeletedAt == null
            ),
        };

        if (_canonicalId is { } canonicalId)
        {
            // The column's collation ignores case, so the comparison does.
            subitems = subitems.Where(s => s.CanonicalId == canonicalId);
        }

        if (_isOnPage is not null)
        {
            subitems = subitems.Where(_isOnPage);
        }

        return Sort.Order(subitems, _sorts);
    }

    /// <summary>The cursor of the page after the one that ends with the subitem.</summary>
    public KeysetCursor CursorAfter(Subitem subitem) =>
        KeysetCursor.After(subitem, Fingerprint(), _sorts);

    private Expression<Func<Subitem, bool>>? ParseCursor(string text, List<FieldError> errors)
    {
        var cursor = KeysetCursor.Parse(text);
        if (cursor is not null && cursor.List != Fingerprint())
        {
            errors.Add(
                new FieldError(
                    SubitemListRequest.CursorParameter,
                    CursorErrorCodes.Mismatched,
                    "This cursor is from another business item's subitems, or a list with another sort, or other filters. Use the ones it came from, or leave it out to start again."
                )
            );
            return null;
        }

        var isOnPage = cursor?.IsBefore(_sorts);
        if (isOnPage is null)
        {
            errors.Add(
                Invalid(
                    SubitemListRequest.CursorParameter,
                    "Use a page's nextCursor, as it was given."
                )
            );
        }

        return isOnPage;
    }

    // Of what decides which subitems the list has, and their order, but not of the limit,
    // which changes neither. The business item's ID is in it, so that a cursor from
    // another business item's list is refused, rather than going on from a subitem that
    // this list doesn't have. A hash, so that a cursor doesn't grow with the filters.
    private string Fingerprint() =>
        Convert.ToHexStringLower(
            SHA256.HashData(
                JsonSerializer.SerializeToUtf8Bytes(
                    new object?[]
                    {
                        _businessItemId,
                        string.Join(',', _sorts),
                        // Canonical IDs are ASCII, and ignore case.
                        _canonicalId?.ToUpperInvariant(),
                        _draft,
                        _trashed,
                    }
                )
            )
        )[..16];

    private static int ParseLimit(int? input, List<FieldError> errors)
    {
        var limit = input ?? DefaultLimit;
        if (limit is < 1 or > MaxLimit)
        {
            errors.Add(
                Invalid(SubitemListRequest.LimitParameter, $"Ask for 1 to {MaxLimit} subitems.")
            );
        }

        return limit;
    }

    private static IReadOnlyList<Sort<Subitem>> ParseSort(string? input, List<FieldError> errors)
    {
        if (SubitemSort.Parse(input ?? SubitemSort.Default) is { } sorts)
        {
            return sorts;
        }

        errors.Add(
            Invalid(
                SubitemListRequest.SortParameter,
                "Sort by month, by when each was last changed, as updatedAt, or by when each was deleted, as deletedAt, with a hyphen before one for the latest first, such as -month."
            )
        );
        return [];
    }

    private static FieldError Invalid(string parameter, string message) =>
        new(parameter, FieldErrorCodes.Invalid, message);
}
