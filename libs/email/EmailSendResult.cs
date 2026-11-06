using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace B2cStarter.Email;

/// <summary>
/// Whether the SMTP server accepted an email: either <see cref="Sent"/>, or
/// <see cref="NotSent"/>, with a problem for the caller to show.
/// </summary>
public abstract record EmailSendResult
{
    /// <summary>
    /// The <c>code</c> of the problem when an email isn't sent. Clients branch on it, such
    /// as to ask the person to try again later.
    /// </summary>
    public const string NotSentCode = "emailNotSent";

    private EmailSendResult() { }

    public sealed record Sent : EmailSendResult;

    /// <param name="Problem">
    /// A <c>503</c>, whose <c>code</c> is <see cref="NotSentCode"/>, which says nothing
    /// about why, since that's for the log.
    /// </param>
    public sealed record NotSent(ProblemDetails Problem) : EmailSendResult;

    internal static NotSent NotSentNow() =>
        new(
            new ProblemDetails
            {
                Status = StatusCodes.Status503ServiceUnavailable,
                Title = "The email couldn't be sent. Try again in a few minutes.",
                Extensions = { [ProblemCodes.ExtensionKey] = NotSentCode },
            }
        );
}
