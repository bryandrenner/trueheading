namespace B2cStarter.Api.Joining;

/// <summary>
/// What joining asks of the caller, and what they've done of it. Until they've joined,
/// and accepted each document's current version, the product's operations answer with a
/// <c>joinRequired</c> problem, and the web client shows its join step.
/// </summary>
/// <param name="Joined">Whether the caller has a user, with a personal team.</param>
/// <param name="MinimumAge">The age, in years, that joining asks them to attest to.</param>
/// <param name="Terms">The terms' current version, and whether they've accepted it.</param>
/// <param name="PrivacyPolicy">
/// The privacy policy's current version, and whether they've accepted it.
/// </param>
/// <param name="HomepageUrl">
/// Where the product's homepage is, which the web client's footer links to, beside the
/// documents, on every page, the join step's included.
/// </param>
internal sealed record JoinStatus(
    bool Joined,
    int MinimumAge,
    LegalDocumentStatus Terms,
    LegalDocumentStatus PrivacyPolicy,
    string HomepageUrl
);

/// <param name="Version">The current version.</param>
/// <param name="Url">Where to read it.</param>
/// <param name="Accepted">Whether the caller has accepted the current version.</param>
internal sealed record LegalDocumentStatus(string Version, string Url, bool Accepted);

/// <summary>What a person gives to join.</summary>
/// <param name="DisplayName">What to call them.</param>
/// <param name="AttestsMinimumAge">
/// Whether they attest that they're at least the minimum age, without which they can't
/// join.
/// </param>
/// <param name="TermsVersion">The version of the terms they accept.</param>
/// <param name="PrivacyPolicyVersion">The version of the privacy policy they accept.</param>
internal sealed record JoinRequest(
    string? DisplayName,
    bool AttestsMinimumAge,
    string? TermsVersion,
    string? PrivacyPolicyVersion
);

/// <summary>
/// The newer versions that a user who has joined accepts, leaving out a document whose
/// current version they've already accepted.
/// </summary>
internal sealed record LegalAcceptanceRequest(
    string? TermsVersion = null,
    string? PrivacyPolicyVersion = null
);
