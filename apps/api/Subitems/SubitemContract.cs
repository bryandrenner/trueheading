using B2cStarter.Database;
using B2cStarter.ServiceDefaults;

namespace B2cStarter.Api.Subitems;

/// <summary>
/// What a client gives for a subitem of a BusinessItem. Every field is required, unless
/// it's a draft, which may leave out every field. Whatever is given is checked, draft or
/// not, and each mistake is answered by its field, in a validation problem's
/// <c>errors</c>, with a stable code for each in its <c>errorCodes</c>.
/// </summary>
/// <param name="CanonicalId">
/// What its business item's users call it: 1 to 64 letters, digits, <c>.</c>, <c>_</c>, and
/// <c>-</c>, starting with a letter or digit, as a BusinessItem's is, unique among its
/// business item's finished subitems outside the trash, ignoring case. Another business item's subitems may
/// have it. A draft's may be shared, changed, or left out, but a finished subitem's can't
/// be changed.
/// </param>
/// <param name="Name">What it's called: 1 to 200 characters, on one line.</param>
/// <param name="Month">
/// A year and a month, as ISO 8601 writes them, such as <c>2027-03</c>, unique among its
/// business item's finished subitems outside the trash. Drafts don't collide.
/// </param>
/// <param name="Draft">
/// Whether it's a draft, which may leave out every field. Left out, it isn't one.
/// </param>
internal sealed record SubitemRequest(
    string? CanonicalId = null,
    string? Name = null,
    string? Month = null,
    bool? Draft = null
)
{
    public SubitemFields ToFields() => new(CanonicalId, Name, Month, Draft ?? false);
}

/// <summary>
/// What a client gives to change a subitem, which replaces every field. Each is as
/// <see cref="SubitemRequest"/> says, and one that's left out is empty, but the
/// <c>canonicalId</c> of a subitem that's finished before the update, which can't be
/// changed. For one, it's kept when it's left out, and refused when it's another.
/// </summary>
/// <param name="CanonicalId">
/// A draft's canonical ID, which may finish it, or a finished subitem's as it is, or none,
/// since a finished subitem's can't be changed.
/// </param>
/// <param name="Name">What it's called: 1 to 200 characters, on one line.</param>
/// <param name="Month">
/// A year and a month, as ISO 8601 writes them, such as <c>2027-03</c>, unique among its
/// business item's finished subitems.
/// </param>
/// <param name="Draft">
/// Whether it's a draft, which may leave out every field. Left out, it isn't one.
/// </param>
internal sealed record SubitemUpdateRequest(
    string? CanonicalId = null,
    string? Name = null,
    string? Month = null,
    bool? Draft = null
)
{
    /// <summary>
    /// The fields, with the subitem's own canonical ID, if it's finished, or the request's,
    /// if it's a draft.
    /// </summary>
    public SubitemFields ToFields(Subitem subitem)
    {
        ArgumentNullException.ThrowIfNull(subitem);

        return new(
            subitem.IsDraft ? CanonicalId : subitem.CanonicalId,
            Name,
            Month,
            Draft ?? false
        );
    }

    /// <summary>
    /// The error of a canonical ID that would change a finished subitem's, which can't be
    /// changed, if the request gives one.
    /// </summary>
    public FieldError? UnchangeableCanonicalId(Subitem subitem)
    {
        ArgumentNullException.ThrowIfNull(subitem);

        return subitem.IsDraft || CanonicalId is null || CanonicalId.Trim() == subitem.CanonicalId
            ? null
            : new FieldError(
                SubitemFields.CanonicalIdField,
                SubitemErrorCodes.Unchangeable,
                "A finished subitem's canonical ID can't be changed. Leave it out, or give the one it has."
            );
    }
}

/// <summary>
/// A subitem of one of the team's BusinessItems. Each field is present, unless it's a
/// draft.
/// </summary>
/// <param name="Id">Its ID, which names it in the API, and never changes.</param>
/// <param name="BusinessItemId">The ID of the business item it belongs to.</param>
/// <param name="CanonicalId">
/// What its business item's users call it, which a finished subitem has, and never changes,
/// while a draft's may be shared, changed, or left out.
/// </param>
/// <param name="Draft">Whether it's a draft, which may leave out every other field.</param>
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
/// <param name="DeletedAt">
/// When it was moved to its business item's subitem trash, or none, when it isn't there. A
/// subitem in the trash can't be changed until it's restored.
/// </param>
internal sealed record SubitemResponse(
    Guid Id,
    Guid BusinessItemId,
    string? CanonicalId,
    bool Draft,
    string? Name,
    string? Month,
    int Version,
    DateTimeOffset CreatedAt,
    Guid CreatedBy,
    string? CreatedDevice,
    DateTimeOffset UpdatedAt,
    Guid UpdatedBy,
    string? UpdatedDevice,
    DateTimeOffset? DeletedAt
)
{
    public static SubitemResponse From(Subitem subitem)
    {
        ArgumentNullException.ThrowIfNull(subitem);

        return new SubitemResponse(
            subitem.Id,
            subitem.BusinessItemId,
            subitem.CanonicalId,
            subitem.IsDraft,
            subitem.Name,
            subitem.Month is { } month ? SubitemContent.FormatMonth(month) : null,
            subitem.Version,
            subitem.CreatedAt,
            subitem.CreatedBy,
            subitem.CreatedDevice,
            subitem.UpdatedAt,
            subitem.UpdatedBy,
            subitem.UpdatedDevice,
            subitem.DeletedAt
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
