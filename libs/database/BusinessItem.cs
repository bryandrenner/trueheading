using System.Text.Json.Serialization;

namespace B2cStarter.Database;

/// <summary>
/// The exemplar of a business entity, which every later one copies: a team's item, with
/// a canonical ID that its users choose, a name, a period, a measure, a rank, a tier, and
/// notes, each as <see cref="BusinessItemContent"/> checks them. A draft may leave out
/// every field but its canonical ID. It records who wrote it, when, and on what device,
/// from its first row, since none of that can be backfilled.
/// </summary>
public sealed class BusinessItem : ITeamOwned
{
    /// <summary>The longest label of the device that wrote an item.</summary>
    public const int DeviceMaxLength = 64;

    public Guid Id { get; init; }

    public required Guid TeamId { get; init; }

    /// <summary>
    /// What the team's users call the item, unique within the team, ignoring case. It
    /// can't be changed once the item is saved, so nothing that refers to an item
    /// should key by it.
    /// </summary>
    public required string CanonicalId { get; init; }

    /// <summary>
    /// Whether it's a draft, which may leave out every field but its canonical ID. One
    /// that isn't has each field but its notes, as a check constraint makes sure.
    /// </summary>
    public required bool IsDraft { get; set; }

    public required string? Name { get; set; }

    public required DateTimeOffset? StartsAt { get; set; }

    public required DateTimeOffset? EndsAt { get; set; }

    public required decimal? Measure { get; set; }

    /// <summary>
    /// Unique within the team, when it's given. Saving another item's rank doesn't shift
    /// it, and drafts without one don't collide.
    /// </summary>
    public required int? Rank { get; set; }

    public required BusinessItemTier? Tier { get; set; }

    public string? Notes { get; set; }

    /// <summary>
    /// Which writing of it this is, from 1, so that a write that names the version it
    /// changes can't overwrite a newer one unknowingly. The database checks it too, as EF's
    /// concurrency token, when several write at once.
    /// </summary>
    public int Version { get; private set; } = 1;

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

    /// <summary>A new item, in the team, with the content, as the user writes it.</summary>
    public static BusinessItem Create(
        Guid id,
        Guid teamId,
        BusinessItemContent content,
        BusinessItemWrite write
    )
    {
        ArgumentNullException.ThrowIfNull(content);
        ArgumentNullException.ThrowIfNull(write);

        return new BusinessItem
        {
            Id = id,
            TeamId = teamId,
            CanonicalId = content.CanonicalId,
            IsDraft = content.IsDraft,
            Name = content.Name,
            StartsAt = content.StartsAt,
            EndsAt = content.EndsAt,
            Measure = content.Measure,
            Rank = content.Rank,
            Tier = content.Tier,
            Notes = content.Notes,
            CreatedAt = write.At,
            CreatedBy = write.By,
            CreatedDevice = write.Device,
            UpdatedAt = write.At,
            UpdatedBy = write.By,
            UpdatedDevice = write.Device,
        };
    }

    /// <summary>
    /// The item's next version, with the content, as the user writes it.
    /// </summary>
    /// <exception cref="ArgumentException">
    /// The content has another canonical ID, which can't be changed.
    /// </exception>
    public void Update(BusinessItemContent content, BusinessItemWrite write)
    {
        ArgumentNullException.ThrowIfNull(content);
        ArgumentNullException.ThrowIfNull(write);
        if (content.CanonicalId != CanonicalId)
        {
            throw new ArgumentException("A canonical ID can't be changed.", nameof(content));
        }

        IsDraft = content.IsDraft;
        Name = content.Name;
        StartsAt = content.StartsAt;
        EndsAt = content.EndsAt;
        Measure = content.Measure;
        Rank = content.Rank;
        Tier = content.Tier;
        Notes = content.Notes;
        UpdatedAt = write.At;
        UpdatedBy = write.By;
        UpdatedDevice = write.Device;
        Version++;
    }
}

/// <summary>Who wrote an item, when, and on what device.</summary>
/// <param name="At">When.</param>
/// <param name="By">The ID of the user who wrote it.</param>
/// <param name="Device">
/// A coarse label of their device, such as "iPhone · Safari", or none, when it can't be
/// told.
/// </param>
public sealed record BusinessItemWrite(DateTimeOffset At, Guid By, string? Device);

/// <summary>A BusinessItem's tier.</summary>
// Named as users see them, in the API too, rather than in camelCase, as other enums are.
public enum BusinessItemTier
{
    [JsonStringEnumMemberName("A")]
    A,

    [JsonStringEnumMemberName("B")]
    B,

    [JsonStringEnumMemberName("C")]
    C,
}

/// <summary>
/// The names of the unique indexes that keep a canonical ID and a rank to one item in a
/// team, by which a refused save says which was taken.
/// </summary>
public static class BusinessItemIndexes
{
    public const string TeamCanonicalId = "ix_business_items_team_id_canonical_id";
    public const string TeamRank = "ix_business_items_team_id_rank";
}
