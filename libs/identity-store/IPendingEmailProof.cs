namespace B2cStarter.IdentityStore;

/// <summary>
/// A request to prove an email, which an email answers with a link and a code: what
/// decides whether either still works, whatever the proof is for.
/// </summary>
public interface IPendingEmailProof
{
    DateTimeOffset ExpiresAt { get; }

    /// <summary>How many wrong codes the asking browser has entered.</summary>
    int WrongCodes { get; }

    /// <summary>When a newer request made this one stop working.</summary>
    DateTimeOffset? SupersededAt { get; }

    /// <summary>When its link or its code was proven, which it can be only once.</summary>
    DateTimeOffset? UsedAt { get; }
}
