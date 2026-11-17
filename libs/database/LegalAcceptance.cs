namespace B2cStarter.Database;

/// <summary>
/// A user's acceptance of one version of the terms or the privacy policy. Each is kept
/// once a newer version is accepted, so that what a user agreed to, and when, can always
/// be shown.
/// </summary>
/// <remarks>Team-independent, as the user is, so it has no <c>team_id</c>.</remarks>
public sealed class LegalAcceptance
{
    public const int VersionMaxLength = 64;

    public Guid Id { get; init; }

    public required Guid UserId { get; init; }

    public required LegalDocument Document { get; init; }

    /// <summary>The version accepted, as the API's configuration named it.</summary>
    public required string Version { get; init; }

    public required DateTimeOffset AcceptedAt { get; init; }

    public User? User { get; init; }
}

/// <summary>A document that a user accepts to use the product.</summary>
public enum LegalDocument
{
    Terms,
    PrivacyPolicy,
}
