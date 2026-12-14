namespace B2cStarter.IdentityStore;

/// <summary>
/// A visitor's request to sign in with an email, which the sign-in email answers with a
/// link and a code. It holds only hashes of those secrets, and of the cookie that binds
/// the code to the browser that asked, so that reading this table signs no one in.
/// </summary>
/// <remarks>
/// It's kept apart from Identity's identities, since it exists before any identity
/// does: an identity is created only once its email is proven. Identity's own token
/// providers need an existing identity to issue a token, and track neither single use,
/// superseding, nor wrong codes.
/// </remarks>
public sealed class PendingSignIn : IPendingEmailProof
{
    public Guid Id { get; init; }

    /// <summary>
    /// The email as the visitor gave it, trimmed and normalized to NFC, which the email
    /// is sent to, and an identity is created with.
    /// </summary>
    public required string Email { get; init; }

    /// <summary>
    /// The email as Identity's <c>NormalizedEmail</c> compares it, ignoring case, so that
    /// a newer request supersedes this one, and the emails sent to one address are
    /// counted, however it's cased.
    /// </summary>
    public required string NormalizedEmail { get; init; }

    /// <summary>A SHA-256 hash of the link's random token.</summary>
    public required byte[] LinkTokenHash { get; init; }

    /// <summary>
    /// A hash of the code, keyed by the browser's binding, so that the code can be
    /// checked only with the cookie of the browser that asked for it.
    /// </summary>
    public required byte[] CodeHash { get; init; }

    /// <summary>A SHA-256 hash of the random value in the asking browser's cookie.</summary>
    public required byte[] BrowserBindingHash { get; init; }

    /// <summary>
    /// The local URL to send the browser to once signed in, such as the authorization
    /// request of the client that asked for the sign-in.
    /// </summary>
    public string? ReturnUrl { get; init; }

    public required DateTimeOffset RequestedAt { get; init; }

    public required DateTimeOffset ExpiresAt { get; init; }

    /// <summary>How many wrong codes the asking browser has entered.</summary>
    public int WrongCodes { get; set; }

    /// <summary>When a newer request for the same email made this one stop working.</summary>
    public DateTimeOffset? SupersededAt { get; set; }

    /// <summary>When its link or its code signed someone in, which only one can.</summary>
    public DateTimeOffset? UsedAt { get; set; }
}
