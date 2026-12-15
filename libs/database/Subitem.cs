namespace B2cStarter.Database;

/// <summary>
/// The exemplar of a child entity, which belongs to one <see cref="BusinessItem"/>, in its
/// team: a subitem, with a canonical ID that its users choose, a name, and a month, each as
/// <see cref="SubitemContent"/> checks them. Its canonical ID and its month are unique among
/// its business item's finished subitems outside the trash. A draft may leave out every
/// field, and holds nothing unique. It records who wrote it, when, and on what device, from
/// its first row, since none of that can be backfilled.
/// </summary>
/// <remarks>
/// Its table has a trash already, so that its unique indexes, which leave it out, were
/// written once, though no subitem can be trashed yet.
/// </remarks>
public sealed class Subitem : ITeamOwned
{
    /// <summary>The longest label of the device that wrote a subitem.</summary>
    public const int DeviceMaxLength = 64;

    public Guid Id { get; init; }

    /// <summary>Its business item's team, as a composite foreign key makes sure.</summary>
    public required Guid TeamId { get; init; }

    /// <summary>The business item it belongs to, which it never leaves.</summary>
    public required Guid BusinessItemId { get; init; }

    /// <summary>
    /// What its business item's users call it, unique among its business item's finished
    /// subitems outside the trash, ignoring case, since its address is under its business
    /// item's. A draft's can be changed, shared, or left out, but a finished subitem's can't
    /// be changed, so nothing that refers to a subitem should key by it.
    /// </summary>
    public required string? CanonicalId { get; set; }

    /// <summary>
    /// Whether it's a draft, which may leave out every field. One that isn't has each, as a
    /// check constraint makes sure.
    /// </summary>
    public required bool IsDraft { get; set; }

    public required string? Name { get; set; }

    /// <summary>
    /// Its month, as the first day of it, which a check constraint makes sure, unique among
    /// its business item's finished subitems outside the trash.
    /// </summary>
    public required DateOnly? Month { get; set; }

    /// <summary>
    /// Which writing of it this is, from 1, so that a write that names the version it
    /// changes can't overwrite a newer one unknowingly.
    /// </summary>
    public int Version { get; private set; } = 1;

    /// <summary>When it was moved to the trash, or none, while it isn't there.</summary>
    public DateTimeOffset? DeletedAt { get; private set; }

    public required DateTimeOffset CreatedAt { get; init; }

    /// <summary>The ID of the user who created it.</summary>
    public required Guid CreatedBy { get; init; }

    /// <summary>A coarse label of the device that created it, such as "iPhone · Safari".</summary>
    public string? CreatedDevice { get; init; }

    public required DateTimeOffset UpdatedAt { get; set; }

    /// <summary>The ID of the user who last changed it.</summary>
    public required Guid UpdatedBy { get; set; }

    /// <summary>A coarse label of the device that last changed it.</summary>
    public string? UpdatedDevice { get; set; }

    /// <summary>A new subitem of the business item, with the content, as the user writes it.</summary>
    public static Subitem Create(
        Guid id,
        BusinessItem businessItem,
        SubitemContent content,
        SubitemWrite write
    )
    {
        ArgumentNullException.ThrowIfNull(businessItem);
        ArgumentNullException.ThrowIfNull(content);
        ArgumentNullException.ThrowIfNull(write);

        return new Subitem
        {
            Id = id,
            // Its business item's, which the composite foreign key requires.
            TeamId = businessItem.TeamId,
            BusinessItemId = businessItem.Id,
            CanonicalId = content.CanonicalId,
            IsDraft = content.IsDraft,
            Name = content.Name,
            Month = content.Month,
            CreatedAt = write.At,
            CreatedBy = write.By,
            CreatedDevice = write.Device,
            UpdatedAt = write.At,
            UpdatedBy = write.By,
            UpdatedDevice = write.Device,
        };
    }

    /// <summary>
    /// The subitem's next version, with the content, as the user writes it. While it's a
    /// draft, that may change its canonical ID, as finishing it may.
    /// </summary>
    /// <exception cref="ArgumentException">
    /// It's finished, and the content has another canonical ID, which can't be changed.
    /// </exception>
    public void Update(SubitemContent content, SubitemWrite write)
    {
        ArgumentNullException.ThrowIfNull(content);
        ArgumentNullException.ThrowIfNull(write);
        if (!IsDraft && content.CanonicalId != CanonicalId)
        {
            throw new ArgumentException(
                "A finished subitem's canonical ID can't be changed.",
                nameof(content)
            );
        }

        CanonicalId = content.CanonicalId;
        IsDraft = content.IsDraft;
        Name = content.Name;
        Month = content.Month;
        Record(write);
    }

    // Each write is a version, which a conflict names by its device and time.
    private void Record(SubitemWrite write)
    {
        UpdatedAt = write.At;
        UpdatedBy = write.By;
        UpdatedDevice = write.Device;
        Version++;
    }
}

/// <summary>Who wrote a subitem, when, and on what device.</summary>
/// <param name="At">When.</param>
/// <param name="By">The ID of the user who wrote it.</param>
/// <param name="Device">
/// A coarse label of their device, such as "iPhone · Safari", or none, when it can't be
/// told.
/// </param>
public sealed record SubitemWrite(DateTimeOffset At, Guid By, string? Device);

/// <summary>
/// The names of the unique indexes that keep a canonical ID and a month to one of a business
/// item's finished subitems outside the trash, by which a refused save says which was taken.
/// </summary>
public static class SubitemIndexes
{
    public const string BusinessItemCanonicalId = "ix_subitems_business_item_id_canonical_id";
    public const string BusinessItemMonth = "ix_subitems_business_item_id_month";
}
