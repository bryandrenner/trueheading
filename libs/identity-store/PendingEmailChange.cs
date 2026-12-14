namespace B2cStarter.IdentityStore;

/// <summary>
/// A signed-in identity's request to change its email to a new address, which an email
/// to that address answers with a link and a code. Proving either changes the identity's
/// email. It holds only hashes of the link's token, of the code, and of the cookie that
/// binds the code to the browser that asked, so that reading this table changes no one's
/// email.
/// </summary>
/// <remarks>
/// It's kept apart from <see cref="PendingSignIn"/>, so that the limits on each, and the
/// superseding of each's emails, don't mix: a newer sign-in email mustn't stop a change's
/// code working, nor the reverse.
/// </remarks>
public sealed class PendingEmailChange : IPendingEmailProof
{
    public Guid Id { get; init; }

    /// <summary>The identity whose email changes, which only it can prove.</summary>
    public required Guid IdentityId { get; init; }

    /// <summary>
    /// The new email as the user gave it, trimmed and normalized to NFC, which the email
    /// is sent to, and the identity's email becomes.
    /// </summary>
    public required string Email { get; init; }

    /// <summary>
    /// The new email as Identity's <c>NormalizedEmail</c> compares it, ignoring case, so
    /// that the emails sent to one address are counted, however it's cased.
    /// </summary>
    public required string NormalizedEmail { get; init; }

    /// <summary>
    /// A SHA-256 hash of the link's token, which works in whichever browser opens it, once
    /// its owner confirms.
    /// </summary>
    /// <remarks>
    /// Null only for a change asked for before the email had a link, which a later
    /// migration removes, along with the column's nullability, once no running version
    /// leaves it out.
    /// </remarks>
    public byte[]? LinkTokenHash { get; init; }

    /// <summary>
    /// A hash of the code, keyed by the browser's binding, so that the code can be
    /// checked only with the cookie of the browser that asked for it.
    /// </summary>
    public required byte[] CodeHash { get; init; }

    /// <summary>A SHA-256 hash of the random value in the asking browser's cookie.</summary>
    public required byte[] BrowserBindingHash { get; init; }

    /// <summary>
    /// The local URL to send the browser to once the email changes, such as the
    /// authorization request of the client that asked for the change.
    /// </summary>
    public string? ReturnUrl { get; init; }

    public required DateTimeOffset RequestedAt { get; init; }

    public required DateTimeOffset ExpiresAt { get; init; }

    /// <summary>How many wrong codes the asking browser has entered.</summary>
    public int WrongCodes { get; set; }

    /// <summary>When a newer request by the same identity made this one stop working.</summary>
    public DateTimeOffset? SupersededAt { get; set; }

    /// <summary>
    /// When its link or its code was proven, which it can be only once, whether or not the
    /// email then changed.
    /// </summary>
    public DateTimeOffset? UsedAt { get; set; }

    /// <summary>
    /// When a browser went on to <see cref="ReturnUrl"/> once the email changed, which
    /// only one may, since a client's authorization request completes only once.
    /// </summary>
    public DateTimeOffset? ContinuedAt { get; set; }
}
