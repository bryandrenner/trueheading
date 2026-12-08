using System.Collections.Concurrent;
using B2cStarter.Email;
using B2cStarter.Identity.ChangeEmail;
using B2cStarter.Identity.SignIn;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// Stands in for the SMTP server, keeping each email that the identity host sends, so
/// that a test can follow its link or enter its code. That the email reaches an inbox is
/// covered by the email library's SMTP tests, and by the cross-host tests.
/// </summary>
public sealed class SentEmails : IEmailSender
{
    private readonly ConcurrentQueue<(string To, object Model)> _sent = new();
    private volatile bool _refuseNext;

    /// <summary>The latest sign-in email to the address, failing if there's none.</summary>
    public SignInEmail.Content LatestSignInEmailTo(string address) =>
        _sent
            .Reverse()
            .Select(sent => sent.To == address ? sent.Model : null)
            .OfType<SignInEmail.Content>()
            .FirstOrDefault()
        ?? throw new InvalidOperationException($"No sign-in email was sent to {address}.");

    /// <summary>The token in the latest sign-in email's link to the address.</summary>
    public string LatestLinkTokenTo(string address) =>
        LatestSignInEmailTo(address).Link.Fragment.TrimStart('#');

    /// <summary>The latest email change email to the address, failing if there's none.</summary>
    public EmailChangeEmail.Content LatestEmailChangeEmailTo(string address) =>
        _sent
            .Reverse()
            .Select(sent => sent.To == address ? sent.Model : null)
            .OfType<EmailChangeEmail.Content>()
            .FirstOrDefault()
        ?? throw new InvalidOperationException($"No email change email was sent to {address}.");

    /// <summary>The code in the latest email change email to the address.</summary>
    public string LatestEmailChangeCodeTo(string address) => LatestEmailChangeEmailTo(address).Code;

    /// <summary>The token in the latest email change email's link to the address.</summary>
    public string LatestEmailChangeLinkTokenTo(string address) =>
        LatestEmailChangeEmailTo(address).Link.Fragment.TrimStart('#');

    /// <summary>The notices to the address that its identity's email changed.</summary>
    public IReadOnlyList<EmailChangedNotice.Content> EmailChangedNoticesTo(string address) =>
        [
            .. _sent
                .Select(sent => sent.To == address ? sent.Model : null)
                .OfType<EmailChangedNotice.Content>(),
        ];

    public int CountTo(string address) => _sent.Count(sent => sent.To == address);

    /// <summary>Makes the next send fail, as when the SMTP server refuses an email.</summary>
    public void RefuseNext() => _refuseNext = true;

    public Task<EmailSendResult> SendAsync<TTemplate, TModel>(
        string recipientAddress,
        TModel model,
        CancellationToken cancellationToken
    )
        where TTemplate : EmailTemplate<TModel>
        where TModel : notnull
    {
        if (_refuseNext)
        {
            _refuseNext = false;
            return Task.FromResult<EmailSendResult>(
                new EmailSendResult.NotSent(
                    new ProblemDetails
                    {
                        Status = StatusCodes.Status503ServiceUnavailable,
                        Extensions = { ["code"] = EmailSendResult.NotSentCode },
                    }
                )
            );
        }

        _sent.Enqueue((recipientAddress, model));
        return Task.FromResult<EmailSendResult>(new EmailSendResult.Sent());
    }
}
