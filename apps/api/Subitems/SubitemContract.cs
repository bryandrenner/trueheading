using B2cStarter.Database;

namespace B2cStarter.Api.Subitems;

/// <summary>
/// What a client gives for a subitem of a BusinessItem. Every field is required. Each
/// mistake is answered by its field, in a validation problem's <c>errors</c>, with a stable
/// code for each in its <c>errorCodes</c>.
/// </summary>
/// <param name="CanonicalId">
/// What its business item's users call it: 1 to 64 letters, digits, <c>.</c>, <c>_</c>, and
/// <c>-</c>, starting with a letter or digit, as a BusinessItem's is, unique among its
/// business item's subitems, ignoring case. Another business item's subitems may have it.
/// </param>
/// <param name="Name">What it's called: 1 to 200 characters, on one line.</param>
/// <param name="Month">
/// A year and a month, as ISO 8601 writes them, such as <c>2027-03</c>, unique among its
/// business item's subitems.
/// </param>
internal sealed record SubitemRequest(
    string? CanonicalId = null,
    string? Name = null,
    string? Month = null
)
{
    public SubitemFields ToFields() => new(CanonicalId, Name, Month);
}

/// <summary>A subitem of one of the team's BusinessItems.</summary>
/// <param name="Id">Its ID, which names it in the API, and never changes.</param>
/// <param name="BusinessItemId">The ID of the business item it belongs to.</param>
/// <param name="CanonicalId">What its business item's users call it.</param>
/// <param name="Name">What it's called.</param>
/// <param name="Month">Its year and month, such as <c>2027-03</c>.</param>
/// <param name="Version">
/// Which writing of it this is, from 1. Its <c>ETag</c> is the same, in quotes.
/// </param>
/// <param name="CreatedAt">When it was created.</param>
/// <param name="CreatedBy">The ID of the user who created it.</param>
/// <param name="CreatedDevice">
/// A coarse label of the device that created it, such as "iPhone · Safari", unless it
/// couldn't be told.
/// </param>
/// <param name="UpdatedAt">When it was last changed.</param>
/// <param name="UpdatedBy">The ID of the user who last changed it.</param>
/// <param name="UpdatedDevice">A coarse label of the device that last changed it.</param>
internal sealed record SubitemResponse(
    Guid Id,
    Guid BusinessItemId,
    string CanonicalId,
    string Name,
    string Month,
    int Version,
    DateTimeOffset CreatedAt,
    Guid CreatedBy,
    string? CreatedDevice,
    DateTimeOffset UpdatedAt,
    Guid UpdatedBy,
    string? UpdatedDevice
)
{
    /// <exception cref="InvalidOperationException">
    /// The subitem leaves out a field, as only a draft may, though there are none yet.
    /// </exception>
    public static SubitemResponse From(Subitem subitem)
    {
        ArgumentNullException.ThrowIfNull(subitem);
        if (subitem is not { CanonicalId: { } canonicalId, Name: { } name, Month: { } month })
        {
            throw new InvalidOperationException(
                $"The subitem {subitem.Id} leaves out a field, which only a draft may."
            );
        }

        return new SubitemResponse(
            subitem.Id,
            subitem.BusinessItemId,
            canonicalId,
            name,
            SubitemContent.FormatMonth(month),
            subitem.Version,
            subitem.CreatedAt,
            subitem.CreatedBy,
            subitem.CreatedDevice,
            subitem.UpdatedAt,
            subitem.UpdatedBy,
            subitem.UpdatedDevice
        );
    }
}

/// <summary>A page of the subitems that a list found, in its order.</summary>
/// <param name="Items">The page's subitems.</param>
/// <param name="NextCursor">
/// What to give as <c>cursor</c>, with the same sort and filter, for the next page, or
/// none, on the last.
/// </param>
internal sealed record SubitemPage(IReadOnlyList<SubitemResponse> Items, string? NextCursor);
