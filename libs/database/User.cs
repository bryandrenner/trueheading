namespace B2cStarter.Database;

/// <summary>
/// A person who has joined the product: the product org's customer. Their identity, and
/// how they sign in, are the identity host's. A user refers to it by its OIDC
/// <c>sub</c>, with no foreign key across the two databases.
/// </summary>
/// <remarks>
/// Team-independent, so it has no <c>team_id</c>. A user exists only once its person has
/// attested to the minimum age, so the attestation is part of it, rather than a row that
/// might be missing.
/// </remarks>
public sealed class User
{
    public const int SubjectMaxLength = 255;
    public const int DisplayNameMaxLength = 100;

    public Guid Id { get; init; }

    /// <summary>The ID of their identity, at the identity host: the OIDC <c>sub</c>.</summary>
    public required string Subject { get; init; }

    /// <summary>What the product calls them, trimmed and normalized to NFC.</summary>
    public required string DisplayName { get; set; }

    /// <summary>
    /// The minimum age they attested to being at least, which was the configured one
    /// when they joined.
    /// </summary>
    public required int AttestedMinimumAge { get; init; }

    public required DateTimeOffset AgeAttestedAt { get; init; }

    public required DateTimeOffset JoinedAt { get; init; }

    /// <summary>Each version of the terms or the privacy policy they've accepted.</summary>
    public ICollection<LegalAcceptance> LegalAcceptances { get; init; } = [];

    public ICollection<Membership> Memberships { get; init; } = [];
}
