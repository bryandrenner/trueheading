namespace B2cStarter.Database;

/// <summary>
/// The exemplar of a child entity, which belongs to one <see cref="BusinessItem"/>, in its
/// team: a subitem, with a canonical ID that its users choose, a name, and a month, each as
/// <see cref="SubitemContent"/> checks them. Its canonical ID and its month are unique among
/// its business item's finished subitems outside the trash. A draft may leave out every
/// field, and holds nothing unique. It records who wrote it, when, and on what device, from
/// its first row, since none of that can be backfilled. Deleting it moves it to its business
/// item's subitem trash, from which it can be restored, and while it's there, it can't be
/// changed, and another subitem may take its canonical ID or month. While its business item
/// is in the trash, its subitems are kept as they are, and none can be added, changed,
/// trashed, or restored, which only <see cref="Create"/> can tell by itself. Each other
/// write is for the caller to refuse.
/// </summary>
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

    /// <summary>Whether it's in the trash.</summary>
    public bool IsInTrash => DeletedAt is not null;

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
    /// <exception cref="ArgumentException">
    /// The business item is in the trash, where its subitems can't be added to.
    /// </exception>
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
        if (businessItem.IsInTrash)
        {
            throw new ArgumentException(
                "A business item in the trash takes no new subitem.",
                nameof(businessItem)
            );
        }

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
    /// <exception cref="InvalidOperationException">It's in the trash.</exception>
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

        if (IsInTrash)
        {
            throw new InvalidOperationException("A subitem in the trash can't be changed.");
        }

        CanonicalId = content.CanonicalId;
        IsDraft = content.IsDraft;
        Name = content.Name;
        Month = content.Month;
        Record(write);
    }

    /// <summary>
    /// Moves it to the trash, as its next version, keeping its content, canonical ID, and
    /// month, though another subitem may then take them.
    /// </summary>
    /// <exception cref="InvalidOperationException">It's in the trash already.</exception>
    public void Trash(SubitemWrite write)
    {
        ArgumentNullException.ThrowIfNull(write);
        if (IsInTrash)
        {
            throw new InvalidOperationException("The subitem is in the trash already.");
        }

        DeletedAt = write.At;
        Record(write);
    }

    /// <summary>
    /// Brings it back from the trash, as it was, as its next version. Whether another
    /// finished subitem has a finished one's canonical ID or month now is for the caller to
    /// check. A draft holds nothing unique, so it always comes back.
    /// </summary>
    /// <exception cref="InvalidOperationException">It isn't in the trash.</exception>
    public void Restore(SubitemWrite write)
    {
        ArgumentNullException.ThrowIfNull(write);
        if (!IsInTrash)
        {
            throw new InvalidOperationException("The subitem isn't in the trash.");
        }

        DeletedAt = null;
        Record(write);
    }

    /// <summary>
    /// Brings it back from the trash as a draft, with its content, as its next version, so
    /// that it comes back even when another finished subitem has its canonical ID or month
    /// now, since a draft holds nothing unique. Finishing it checks them again.
    /// </summary>
    /// <exception cref="InvalidOperationException">It isn't in the trash.</exception>
    public void RestoreAsDraft(SubitemWrite write)
    {
        Restore(write);
        IsDraft = true;
    }

    // Each write is a version, which a conflict names by its device and time, whether it
    // changed the content or moved the subitem to or from the trash.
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
