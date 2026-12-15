using B2cStarter.Database;
using B2cStarter.ServiceDefaults;

namespace B2cStarter.Api.BusinessItems;

/// <summary>
/// What a client gives for a BusinessItem. Every field but <c>notes</c> is required,
/// unless it's a draft, which may leave out every field. Whatever is given is checked,
/// draft or not, and each mistake is answered by its field, in a validation problem's
/// <c>errors</c>, with a stable code for each in its <c>errorCodes</c>.
/// </summary>
/// <param name="CanonicalId">
/// What the team's users call it: 1 to 64 letters, digits, <c>.</c>, <c>_</c>, and
/// <c>-</c>, starting with a letter or digit, unique among the team's finished items,
/// ignoring case. A draft's may be shared, changed, or left out, but a finished item's
/// can't be changed.
/// </param>
/// <param name="Name">What it's called: 1 to 200 characters, on one line.</param>
/// <param name="Start">When it starts.</param>
/// <param name="End">When it ends, which isn't before it starts.</param>
/// <param name="Measure">
/// A decimal, as text, such as <c>12.5</c>, with at most 14 digits before the point,
/// and 4 after it.
/// </param>
/// <param name="Rank">
/// A whole number, from 1, unique among the team's finished items. Saving it doesn't
/// shift another item's. Drafts don't collide.
/// </param>
/// <param name="Tier"><c>A</c>, <c>B</c>, or <c>C</c>.</param>
/// <param name="Notes">Anything else, of at most 4,000 characters.</param>
/// <param name="Draft">
/// Whether it's a draft, which may leave out every field. Left out, it isn't one.
/// </param>
internal sealed record BusinessItemRequest(
    string? CanonicalId = null,
    string? Name = null,
    DateTimeOffset? Start = null,
    DateTimeOffset? End = null,
    string? Measure = null,
    double? Rank = null,
    string? Tier = null,
    string? Notes = null,
    bool? Draft = null
)
{
    public BusinessItemFields ToFields() =>
        new(CanonicalId, Name, Start, End, Measure, Rank, Tier, Notes, Draft ?? false);
}

/// <summary>
/// What a client gives to change a BusinessItem, which replaces every field. Each is as
/// <see cref="BusinessItemRequest"/> says, and one that's left out is empty, but the
/// <c>canonicalId</c> of an item that's finished before the update, which can't be
/// changed. For one, it's kept when it's left out, and refused when it's another.
/// </summary>
internal sealed record BusinessItemUpdateRequest(
    string? CanonicalId = null,
    string? Name = null,
    DateTimeOffset? Start = null,
    DateTimeOffset? End = null,
    string? Measure = null,
    double? Rank = null,
    string? Tier = null,
    string? Notes = null,
    bool? Draft = null
)
{
    /// <summary>
    /// The fields, with the item's own canonical ID, if it's finished, or the request's,
    /// if it's a draft.
    /// </summary>
    public BusinessItemFields ToFields(BusinessItem item)
    {
        ArgumentNullException.ThrowIfNull(item);

        return new(
            item.IsDraft ? CanonicalId : item.CanonicalId,
            Name,
            Start,
            End,
            Measure,
            Rank,
            Tier,
            Notes,
            Draft ?? false
        );
    }

    /// <summary>
    /// The error of a canonical ID that would change a finished item's, which can't be
    /// changed, if the request gives one.
    /// </summary>
    public FieldError? UnchangeableCanonicalId(BusinessItem item)
    {
        ArgumentNullException.ThrowIfNull(item);

        return item.IsDraft || CanonicalId is null || CanonicalId.Trim() == item.CanonicalId
            ? null
            : new FieldError(
                BusinessItemFields.CanonicalIdField,
                BusinessItemErrorCodes.Unchangeable,
                "A finished item's canonical ID can't be changed. Leave it out, or give the one it has."
            );
    }
}

/// <summary>
/// A team's BusinessItem. Each field but <c>notes</c> is present, unless it's a draft.
/// </summary>
/// <param name="Id">Its ID, which names it in the API, and never changes.</param>
/// <param name="CanonicalId">
/// What the team's users call it, which a finished item has, and never changes, while a
/// draft's may be shared, changed, or left out.
/// </param>
/// <param name="Draft">Whether it's a draft, which may leave out every other field.</param>
/// <param name="Name">What it's called.</param>
/// <param name="Start">When it starts.</param>
/// <param name="End">When it ends.</param>
/// <param name="Measure">A decimal, as text, so that no digit is lost, such as <c>12.5</c>.</param>
/// <param name="Rank">A whole number, unique among the team's finished items.</param>
/// <param name="Tier">Its tier.</param>
/// <param name="Notes">Anything else, if given.</param>
/// <param name="Version">
/// Which writing of it this is, from 1. Its <c>ETag</c> is the same, in quotes, which an
/// update gives as <c>If-Match</c>.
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
/// When it was moved to the trash, or none, when it isn't there. An item in the trash can't
/// be changed until it's restored.
/// </param>
internal sealed record BusinessItemResponse(
    Guid Id,
    string? CanonicalId,
    bool Draft,
    string? Name,
    DateTimeOffset? Start,
    DateTimeOffset? End,
    string? Measure,
    int? Rank,
    BusinessItemTier? Tier,
    string? Notes,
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
    public static BusinessItemResponse From(BusinessItem item)
    {
        ArgumentNullException.ThrowIfNull(item);

        return new BusinessItemResponse(
            item.Id,
            item.CanonicalId,
            item.IsDraft,
            item.Name,
            item.StartsAt,
            item.EndsAt,
            item.Measure is { } measure ? BusinessItemContent.FormatMeasure(measure) : null,
            item.Rank,
            item.Tier,
            item.Notes,
            item.Version,
            item.CreatedAt,
            item.CreatedBy,
            item.CreatedDevice,
            item.UpdatedAt,
            item.UpdatedBy,
            item.UpdatedDevice,
            item.DeletedAt
        );
    }
}

/// <summary>A page of the items that a list found, in its order.</summary>
/// <param name="Items">The items.</param>
/// <param name="NextCursor">
/// What to give as <c>cursor</c>, with the same sort and filters, for the next page, or
/// none, on the last.
/// </param>
internal sealed record BusinessItemPage(
    IReadOnlyList<BusinessItemResponse> Items,
    string? NextCursor
);
