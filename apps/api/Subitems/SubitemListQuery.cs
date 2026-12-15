using System.Diagnostics.CodeAnalysis;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Mvc;

namespace B2cStarter.Api.Subitems;

/// <summary>What a client asks a list of a business item's subitems for, before it's checked.</summary>
internal sealed class SubitemListRequest
{
    public const string CanonicalIdParameter = "canonicalId";
    public const string LimitParameter = "limit";

    [FromQuery(Name = CanonicalIdParameter)]
    public string? CanonicalId { get; init; }

    [FromQuery(Name = LimitParameter)]
    public int? Limit { get; init; }
}

/// <summary>
/// What a client asks a list of a business item's subitems for, once checked: its filter,
/// and how many it shows. It lists the finished subitems outside the trash, by month.
/// </summary>
internal sealed class SubitemListQuery
{
    // Part of the contract, so neither can be lowered, as a BusinessItem list's.
    public const int DefaultLimit = 25;
    public const int MaxLimit = 100;

    private string? _canonicalId;

    private SubitemListQuery() { }

    /// <summary>The most subitems that the page has.</summary>
    public int Limit { get; private set; }

    /// <summary>The query, or every parameter's error.</summary>
    public static bool TryParse(
        SubitemListRequest request,
        [NotNullWhen(true)] out SubitemListQuery? query,
        out IReadOnlyList<FieldError> errors
    )
    {
        ArgumentNullException.ThrowIfNull(request);

        var found = new List<FieldError>();
        var parsed = new SubitemListQuery
        {
            Limit = ParseLimit(request.Limit, found),
            _canonicalId = request.CanonicalId?.Trim(),
        };

        errors = found;
        query = found.Count == 0 ? parsed : null;
        return query is not null;
    }

    /// <summary>
    /// The business item's finished subitems outside the trash that the filter matches, by
    /// month, which no two share, then by ID, up to the limit.
    /// </summary>
    public IQueryable<Subitem> ApplyTo(IQueryable<Subitem> subitems, Guid businessItemId)
    {
        // As the unique indexes' filter is written, so that PostgreSQL reads them in order.
        subitems = subitems.Where(s =>
            s.BusinessItemId == businessItemId && !s.IsDraft && s.DeletedAt == null
        );

        if (_canonicalId is { } canonicalId)
        {
            // The column's collation ignores case, so the comparison does.
            subitems = subitems.Where(s => s.CanonicalId == canonicalId);
        }

        return subitems.OrderBy(s => s.Month).ThenBy(s => s.Id).Take(Limit);
    }

    private static int ParseLimit(int? input, List<FieldError> errors)
    {
        var limit = input ?? DefaultLimit;
        if (limit is < 1 or > MaxLimit)
        {
            errors.Add(
                new FieldError(
                    SubitemListRequest.LimitParameter,
                    FieldErrorCodes.Invalid,
                    $"Ask for 1 to {MaxLimit} subitems."
                )
            );
        }

        return limit;
    }
}
