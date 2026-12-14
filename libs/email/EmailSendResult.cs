namespace B2cStarter.Email;

/// <summary>
/// Whether the SMTP server accepted an email: either <see cref="Sent"/>, or
/// <see cref="NotSent"/>. Why it wasn't is for the log, rather than the caller.
/// </summary>
public abstract record EmailSendResult
{
    private EmailSendResult() { }

    public sealed record Sent : EmailSendResult;

    public sealed record NotSent : EmailSendResult;
}
