using B2cStarter.Email;
using B2cStarter.Identity.SignIn;
using B2cStarter.IdentityStore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace B2cStarter.Identity.ChangeEmail;

/// <summary>
/// Changes a signed-in identity's email to a new address, once its owner proves it: it
/// emails a code to the new address, then takes it back, once, within its lifetime, from
/// the browser that asked, as signing in does.
/// </summary>
/// <remarks>
/// Asking does the same work whether or not another identity has the new address, and
/// never looks one up, so that neither the response nor its time says which. Only once
/// the address is proven is a taken one refused.
/// </remarks>
internal sealed partial class EmailChange(
    IdentityStoreDbContext database,
    UserManager<IdentityUser<Guid>> identities,
    ILookupNormalizer normalizer,
    IEmailSender emailSender,
    TimeProvider timeProvider,
    IOptions<EmailSignInOptions> options,
    ILogger<EmailChange> logger
)
{
    private static readonly TimeSpan EmailLimitWindow = TimeSpan.FromDays(1);

    /// <summary>
    /// Emails a code to <paramref name="email"/>, superseding any change that
    /// <paramref name="identity"/> asked for before, unless it's the identity's email
    /// already, or the address has been sent too many emails.
    /// </summary>
    /// <param name="returnUrl">A local URL to send the browser to once it changes.</param>
    public async Task<EmailChangeRequestResult> RequestAsync(
        IdentityUser<Guid> identity,
        EmailAddress email,
        string? returnUrl,
        CancellationToken cancellationToken
    )
    {
        var now = timeProvider.GetUtcNow();
        var normalizedEmail = normalizer.NormalizeEmail(email.Value);
        if (normalizedEmail == identity.NormalizedEmail)
        {
            return new EmailChangeRequestResult.CurrentEmail();
        }

        var retryAfter = await RetryAfterIfLimitedAsync(normalizedEmail, now, cancellationToken);
        if (retryAfter is not null)
        {
            LogTooManyEmails(logger, identity.Id);
            return new EmailChangeRequestResult.TooManyEmails(retryAfter.Value);
        }

        // Only the code and the browser binding are used, until the link arrives.
        var secrets = SignInSecrets.New();
        var pendingChange = new PendingEmailChange
        {
            IdentityId = identity.Id,
            Email = email.Value,
            NormalizedEmail = normalizedEmail,
            CodeHash = SignInSecrets.HashCode(secrets.Code, secrets.BrowserBinding),
            BrowserBindingHash = SignInSecrets.HashBrowserBinding(secrets.BrowserBinding),
            ReturnUrl = returnUrl,
            RequestedAt = now,
            ExpiresAt = now + PendingSignInRules.Lifetime,
        };

        // Committed only once the email is sent, as a sign-in's request is, so that an
        // email that wasn't sent neither supersedes the last one, nor counts towards the
        // address's limit.
        await using var transaction = await database.Database.BeginTransactionAsync(
            cancellationToken
        );
        await database
            .PendingEmailChanges.Where(change =>
                change.IdentityId == identity.Id
                && change.SupersededAt == null
                && change.UsedAt == null
            )
            .ExecuteUpdateAsync(
                update => update.SetProperty(change => change.SupersededAt, now),
                cancellationToken
            );
        database.PendingEmailChanges.Add(pendingChange);
        await database.SaveChangesAsync(cancellationToken);

        var sent = await emailSender.SendAsync<EmailChangeEmail, EmailChangeEmail.Content>(
            email.Value,
            new EmailChangeEmail.Content(
                secrets.Code,
                (int)PendingSignInRules.Lifetime.TotalMinutes
            ),
            cancellationToken
        );
        if (sent is EmailSendResult.NotSent notSent)
        {
            return new EmailChangeRequestResult.NotSent(notSent.Problem);
        }

        await transaction.CommitAsync(cancellationToken);
        LogEmailSent(logger, pendingChange.Id);
        return new EmailChangeRequestResult.Sent(secrets.BrowserBinding);
    }

    /// <summary>
    /// Takes a code back, once, from the browser that asked for it, and changes the
    /// identity's email to the address it proves, unless another identity has it.
    /// </summary>
    /// <param name="identity">The signed-in identity, which must be the one that asked.</param>
    /// <param name="browserBinding">The value of the asking browser's cookie.</param>
    public async Task<EmailChangeProofResult> RedeemCodeAsync(
        IdentityUser<Guid> identity,
        string browserBinding,
        string code,
        CancellationToken cancellationToken
    )
    {
        var now = timeProvider.GetUtcNow();
        var bindingHash = SignInSecrets.HashBrowserBinding(browserBinding);
        var pendingChange = await database
            .PendingEmailChanges.AsNoTracking()
            .SingleOrDefaultAsync(
                change => change.BrowserBindingHash == bindingHash,
                cancellationToken
            );

        // Another identity signed in to this browser since it asked is as good as a
        // browser that never asked.
        if (
            pendingChange is null
            || pendingChange.IdentityId != identity.Id
            || !PendingEmailChangeRules.IsRedeemable(pendingChange, now)
        )
        {
            return new EmailChangeProofResult.Expired();
        }

        if (!PendingEmailChangeRules.HasCodeAttemptsLeft(pendingChange))
        {
            return new EmailChangeProofResult.TooManyWrongCodes();
        }

        if (
            !SignInSecrets.Matches(
                pendingChange.CodeHash,
                SignInSecrets.HashCode(code, browserBinding)
            )
        )
        {
            return await RecordWrongCodeAsync(pendingChange, cancellationToken);
        }

        if (!await TryUseAsync(pendingChange.Id, now, cancellationToken))
        {
            return new EmailChangeProofResult.Expired();
        }

        if (!await TryChangeEmailAsync(identity, pendingChange.Email))
        {
            LogEmailTaken(logger, pendingChange.Id, identity.Id);
            return new EmailChangeProofResult.Taken();
        }

        LogEmailChanged(logger, pendingChange.Id, identity.Id);
        return new EmailChangeProofResult.Changed(identity, pendingChange.ReturnUrl);
    }

    // The email is the username too, so both change, with their normalized forms, in one
    // save. Identity's checks refuse an address that another identity has, and the
    // username's unique index refuses one that another took in between. Renewing the
    // security stamp ends the identity's other sessions at the identity host, once each
    // is next validated.
    private async Task<bool> TryChangeEmailAsync(IdentityUser<Guid> identity, string email)
    {
        identity.UserName = email;
        identity.Email = email;
        identity.EmailConfirmed = true;
        try
        {
            var updated = await identities.UpdateSecurityStampAsync(identity);
            if (updated.Succeeded)
            {
                return true;
            }

            if (!updated.Errors.Any(error => IsDuplicate(error.Code)))
            {
                throw new InvalidOperationException(
                    $"An identity's email couldn't be changed to a proven one: {string.Join(" ", updated.Errors.Select(error => error.Code))}"
                );
            }
        }
        catch (DbUpdateException)
        {
            // The unique index caught what Identity's check didn't.
        }

        // So that nothing later in this scope saves, or signs in with, the address that
        // was refused.
        await database.Entry(identity).ReloadAsync();
        return false;
    }

    private static bool IsDuplicate(string code) =>
        code
            is nameof(IdentityErrorDescriber.DuplicateEmail)
                or nameof(IdentityErrorDescriber.DuplicateUserName);

    // When a request may next be made, if the address has been sent its limit of emails
    // in the window. Counted apart from sign-ins', with the same limit.
    private async Task<TimeSpan?> RetryAfterIfLimitedAsync(
        string normalizedEmail,
        DateTimeOffset now,
        CancellationToken cancellationToken
    )
    {
        var limit = options.Value.EmailsPerAddressPerDay;
        var windowStart = now - EmailLimitWindow;
        var recent = await database
            .PendingEmailChanges.Where(change =>
                change.NormalizedEmail == normalizedEmail && change.RequestedAt > windowStart
            )
            .OrderByDescending(change => change.RequestedAt)
            .Select(change => change.RequestedAt)
            .Take(limit)
            .ToListAsync(cancellationToken);

        // Once the oldest of the latest `limit` leaves the window, there's room for one.
        return recent.Count < limit ? null : recent[^1] + EmailLimitWindow - now;
    }

    // Marks the change used, only if it still can be, so that of two requests at once,
    // one wins. The code's last wrong attempt may have happened since it was read.
    private async Task<bool> TryUseAsync(
        Guid id,
        DateTimeOffset now,
        CancellationToken cancellationToken
    )
    {
        var used = await database
            .PendingEmailChanges.Where(change =>
                change.Id == id
                && change.UsedAt == null
                && change.SupersededAt == null
                && change.ExpiresAt > now
                && change.WrongCodes < PendingSignInRules.MaxWrongCodes
            )
            .ExecuteUpdateAsync(
                update => update.SetProperty(change => change.UsedAt, now),
                cancellationToken
            );

        return used == 1;
    }

    // Counts the wrong code only while there are attempts left, so that guesses at once
    // can't take more than the limit.
    private async Task<EmailChangeProofResult> RecordWrongCodeAsync(
        PendingEmailChange pendingChange,
        CancellationToken cancellationToken
    )
    {
        var counted = await database
            .PendingEmailChanges.Where(change =>
                change.Id == pendingChange.Id
                && change.WrongCodes < PendingSignInRules.MaxWrongCodes
            )
            .ExecuteUpdateAsync(
                update =>
                    update.SetProperty(
                        change => change.WrongCodes,
                        change => change.WrongCodes + 1
                    ),
                cancellationToken
            );
        var attemptsLeft = PendingSignInRules.MaxWrongCodes - pendingChange.WrongCodes - 1;
        LogWrongCode(logger, pendingChange.Id, attemptsLeft);

        return counted == 1 && attemptsLeft > 0
            ? new EmailChangeProofResult.WrongCode(attemptsLeft)
            : new EmailChangeProofResult.TooManyWrongCodes();
    }

    [LoggerMessage(
        EventId = 2201,
        Level = LogLevel.Information,
        Message = "Sent the email for pending email change {PendingEmailChangeId}."
    )]
    private static partial void LogEmailSent(ILogger logger, Guid pendingEmailChangeId);

    [LoggerMessage(
        EventId = 2202,
        Level = LogLevel.Warning,
        Message = "Refused to send identity {IdentityId}'s email change email to an address that has been sent its limit for the day."
    )]
    private static partial void LogTooManyEmails(ILogger logger, Guid identityId);

    [LoggerMessage(
        EventId = 2203,
        Level = LogLevel.Warning,
        Message = "A wrong code was entered for pending email change {PendingEmailChangeId}, which has {AttemptsLeft} attempts left."
    )]
    private static partial void LogWrongCode(
        ILogger logger,
        Guid pendingEmailChangeId,
        int attemptsLeft
    );

    [LoggerMessage(
        EventId = 2204,
        Level = LogLevel.Information,
        Message = "Pending email change {PendingEmailChangeId} changed the email of identity {IdentityId}."
    )]
    private static partial void LogEmailChanged(
        ILogger logger,
        Guid pendingEmailChangeId,
        Guid identityId
    );

    [LoggerMessage(
        EventId = 2205,
        Level = LogLevel.Warning,
        Message = "Pending email change {PendingEmailChangeId} proved an address that another identity has, so identity {IdentityId}'s email is unchanged."
    )]
    private static partial void LogEmailTaken(
        ILogger logger,
        Guid pendingEmailChangeId,
        Guid identityId
    );
}

/// <summary>What becomes of a request for an email change's email.</summary>
internal abstract record EmailChangeRequestResult
{
    private EmailChangeRequestResult() { }

    /// <param name="BrowserBinding">For the asking browser's cookie, which a code needs.</param>
    public sealed record Sent(string BrowserBinding) : EmailChangeRequestResult;

    /// <summary>The address is the identity's email already.</summary>
    public sealed record CurrentEmail : EmailChangeRequestResult;

    /// <param name="RetryAfter">How long until the address may be sent another.</param>
    public sealed record TooManyEmails(TimeSpan RetryAfter) : EmailChangeRequestResult;

    public sealed record NotSent(ProblemDetails Problem) : EmailChangeRequestResult;
}

/// <summary>What becomes of a code that's brought back.</summary>
internal abstract record EmailChangeProofResult
{
    private EmailChangeProofResult() { }

    /// <param name="Identity">The identity, with its new email.</param>
    /// <param name="ReturnUrl">Where the change was asked to return to, if anywhere.</param>
    public sealed record Changed(IdentityUser<Guid> Identity, string? ReturnUrl)
        : EmailChangeProofResult;

    /// <summary>
    /// The address is proven, but another identity has it, so nothing changed. The code
    /// is used up all the same.
    /// </summary>
    public sealed record Taken : EmailChangeProofResult;

    /// <summary>
    /// Unknown, used, superseded by a newer email, past its lifetime, or asked for by
    /// another identity, which the user answers the same way, by asking for a new email.
    /// </summary>
    public sealed record Expired : EmailChangeProofResult;

    public sealed record WrongCode(int AttemptsLeft) : EmailChangeProofResult;

    public sealed record TooManyWrongCodes : EmailChangeProofResult;
}
