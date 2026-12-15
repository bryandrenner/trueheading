using System.Diagnostics.CodeAnalysis;
using System.Linq.Expressions;
using System.Security.Cryptography;
using System.Text.Json;
using B2cStarter.Api.Paging;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Mvc;

namespace B2cStarter.Api.BusinessItems;

/// <summary>What a client asks a list for, before it's checked.</summary>
internal sealed class BusinessItemListRequest
{
    public const string CanonicalIdParameter = "canonicalId";
    public const string TierParameter = "tier";
    public const string DraftParameter = "draft";
    public const string TrashedParameter = "trashed";
    public const string StartFromParameter = "startFrom";
    public const string StartBeforeParameter = "startBefore";
    public const string SortParameter = "sort";
    public const string LimitParameter = "limit";
    public const string CursorParameter = "cursor";

    [FromQuery(Name = CanonicalIdParameter)]
    public string? CanonicalId { get; init; }

    [FromQuery(Name = TierParameter)]
    public string? Tier { get; init; }

    /// <summary>
    /// Whether to list drafts, rather than finished items. Left out, it lists finished
    /// items, outside the trash, and both, in the trash.
    /// </summary>
    [FromQuery(Name = DraftParameter)]
    public bool? Draft { get; init; }

    /// <summary>
    /// Whether to list the trash's items, rather than the others. Left out, it lists the
    /// others.
    /// </summary>
    [FromQuery(Name = TrashedParameter)]
    public bool? Trashed { get; init; }

    [FromQuery(Name = StartFromParameter)]
    public DateTimeOffset? StartFrom { get; init; }

    [FromQuery(Name = StartBeforeParameter)]
    public DateTimeOffset? StartBefore { get; init; }

    [FromQuery(Name = SortParameter)]
    public string? Sort { get; init; }

    [FromQuery(Name = LimitParameter)]
    public int? Limit { get; init; }

    [FromQuery(Name = CursorParameter)]
    public string? Cursor { get; init; }
}

/// <summary>
/// The code of each error that a list's parameter can have, besides those that any field
/// can, in <see cref="FieldErrorCodes"/>.
/// </summary>
internal static class BusinessItemListErrorCodes
{
    /// <summary>The cursor is from a list with another sort, or other filters.</summary>
    public const string Mismatched = "mismatched";
}

/// <summary>What a client asks a list for, once checked: its filters, its order, and its page.</summary>
internal sealed class BusinessItemListQuery
{
    // Part of the contract, so neither can be lowered. A page fills a screen or two, and a
    // script can ask for more at once, without holding a transaction for long.
    public const int DefaultLimit = 25;
    public const int MaxLimit = 100;

    private string? _canonicalId;
    private BusinessItemTier? _tier;
    private bool? _draft;
    private bool _trashed;
    private DateTimeOffset? _startFrom;
    private DateTimeOffset? _startBefore;
    private IReadOnlyList<Sort<BusinessItem>> _sorts = [];
    private Expression<Func<BusinessItem, bool>>? _isOnPage;

    private BusinessItemListQuery() { }

    /// <summary>The most items that the page has.</summary>
    public int Limit { get; private set; }

    /// <summary>The query, or every parameter's error.</summary>
    public static bool TryParse(
        BusinessItemListRequest request,
        [NotNullWhen(true)] out BusinessItemListQuery? query,
        out IReadOnlyList<FieldError> errors
    )
    {
        ArgumentNullException.ThrowIfNull(request);

        var found = new List<FieldError>();
        var parsed = new BusinessItemListQuery
        {
            Limit = ParseLimit(request.Limit, found),
            _canonicalId = request.CanonicalId?.Trim(),
            _tier = ParseTier(request.Tier, found),
            _draft = request.Draft,
            _trashed = request.Trashed ?? false,
            // PostgreSQL's `timestamptz` takes only UTC.
            _startFrom = request.StartFrom?.ToUniversalTime(),
            _startBefore = request.StartBefore?.ToUniversalTime(),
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

    /// <summary>The items that the filters match, after the cursor, in the list's order.</summary>
    public IQueryable<BusinessItem> ApplyTo(IQueryable<BusinessItem> items)
    {
        // Always, since the trash's items are listed only when asked for, and then alone.
        items = _trashed
            ? items.Where(i => i.DeletedAt != null)
            : items.Where(i => i.DeletedAt == null);

        if (_canonicalId is { } canonicalId)
        {
            // The column's collation ignores case, so the comparison does.
            items = items.Where(i => i.CanonicalId == canonicalId);
        }

        if (_tier is { } tier)
        {
            items = items.Where(i => i.Tier == tier);
        }

        // Outside the trash, drafts are listed only when asked for, and then alone, since
        // an item is found at another address while it's a draft. The trash lists both,
        // unless asked otherwise.
        if ((_trashed ? _draft : _draft ?? false) is { } draft)
        {
            items = items.Where(i => i.IsDraft == draft);
        }

        if (_startFrom is { } startFrom)
        {
            items = items.Where(i => i.StartsAt >= startFrom);
        }

        if (_startBefore is { } startBefore)
        {
            items = items.Where(i => i.StartsAt < startBefore);
        }

        if (_isOnPage is not null)
        {
            items = items.Where(_isOnPage);
        }

        return Sort.Order(items, _sorts);
    }

    /// <summary>The cursor of the page after the one that ends with the item.</summary>
    public KeysetCursor CursorAfter(BusinessItem item) =>
        KeysetCursor.After(item, Fingerprint(), _sorts);

    private Expression<Func<BusinessItem, bool>>? ParseCursor(string text, List<FieldError> errors)
    {
        var cursor = KeysetCursor.Parse(text);
        if (cursor is not null && cursor.List != Fingerprint())
        {
            errors.Add(
                new FieldError(
                    BusinessItemListRequest.CursorParameter,
                    BusinessItemListErrorCodes.Mismatched,
                    "This cursor is from a list with another sort, or other filters. Use the ones it came from, or leave it out to start again."
                )
            );
            return null;
        }

        var isOnPage = cursor?.IsBefore(_sorts);
        if (isOnPage is null)
        {
            errors.Add(
                Invalid(
                    BusinessItemListRequest.CursorParameter,
                    "Use a page's nextCursor, as it was given."
                )
            );
        }

        return isOnPage;
    }

    // Of what decides which items the list has, and their order, but not of the limit,
    // which changes neither. A hash, so that a cursor doesn't grow with the filters.
    private string Fingerprint() =>
        Convert.ToHexStringLower(
            SHA256.HashData(
                JsonSerializer.SerializeToUtf8Bytes(
                    new object?[]
                    {
                        string.Join(',', _sorts),
                        // Canonical IDs are ASCII, and ignore case.
                        _canonicalId?.ToUpperInvariant(),
                        _tier?.ToString(),
                        // As it's given, rather than as it's applied, so that a cursor
                        // from before drafts left the list by default still goes on.
                        _draft,
                        _trashed,
                        _startFrom,
                        _startBefore,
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
                Invalid(BusinessItemListRequest.LimitParameter, $"Ask for 1 to {MaxLimit} items.")
            );
        }

        return limit;
    }

    private static BusinessItemTier? ParseTier(string? input, List<FieldError> errors)
    {
        switch (input)
        {
            case null:
                return null;
            case "A":
                return BusinessItemTier.A;
            case "B":
                return BusinessItemTier.B;
            case "C":
                return BusinessItemTier.C;
            default:
                errors.Add(
                    Invalid(BusinessItemListRequest.TierParameter, "Choose tier A, B, or C.")
                );
                return null;
        }
    }

    private static IReadOnlyList<Sort<BusinessItem>> ParseSort(
        string? input,
        List<FieldError> errors
    )
    {
        if (BusinessItemSort.Parse(input ?? BusinessItemSort.Default) is { } sorts)
        {
            return sorts;
        }

        errors.Add(
            Invalid(
                BusinessItemListRequest.SortParameter,
                "Sort by one or more of an item's fields, each once, with a hyphen before one that's descending, such as -start,name. Its notes, and who wrote it, aren't among them."
            )
        );
        return [];
    }

    private static FieldError Invalid(string parameter, string message) =>
        new(parameter, FieldErrorCodes.Invalid, message);
}
