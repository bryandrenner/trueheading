using B2cStarter.Email;
using B2cStarter.Identity.EmailProofs;
using B2cStarter.Identity.SignIn;
using B2cStarter.IdentityStore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace B2cStarter.Identity.ChangeEmail;

/// <summary>
/// Changes a signed-in identity's email to a new address, once its owner proves it, as
/// signing in does: it emails a link and a code to the new address, then takes either
/// back, once, within its lifetime. The code works only in the browser that asked, and
/// the link in any browser, once its owner confirms. Once the email changes, the old
/// address is told.
/// </summary>
/// <remarks>
/// <para>
/// Asking does the same work whether or not another identity has the new address, and
/// never looks one up, so that neither the response nor its time says which. Only once
/// the address is proven is a taken one refused.
/// </para>
/// <para>
/// Once the email changes, one browser tab goes on to the client's request that asked
/// for it, which completes only once: the one that entered the code, or opened the link
/// in the browser that asked, or else the first in that browser to check the change's
/// status. Any other tab is told that it went on elsewhere.
/// </para>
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
    /// <summary>The path of the link's page, in the sign-in UI.</summary>
    public const string LinkPath = "/change-email/link";

    private static readonly TimeSpan EmailLimitWindow = TimeSpan.FromDays(1);

    /// <summary>
    /// Emails a link and a code to <paramref name="email"/>, superseding any change that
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

        var secrets = EmailProofSecrets.New();
        var pendingChange = new PendingEmailChange
        {
            IdentityId = identity.Id,
            Email = email.Value,
            NormalizedEmail = normalizedEmail,
            LinkTokenHash = EmailProofSecrets.HashLinkToken(secrets.LinkToken),
            CodeHash = EmailProofSecrets.HashCode(secrets.Code, secrets.BrowserBinding),
            BrowserBindingHash = EmailProofSecrets.HashBrowserBinding(secrets.BrowserBinding),
            ReturnUrl = returnUrl,
            RequestedAt = now,
            ExpiresAt = now + EmailProofRules.Lifetime,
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
                LinkTo(secrets.LinkToken),
                secrets.Code,
                (int)EmailProofRules.Lifetime.TotalMinutes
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
        var pendingChange = await FindByBrowserBindingAsync(browserBinding, cancellationToken);

        // Another identity signed in to this browser since it asked is as good as a
        // browser that never asked.
        if (
            pendingChange is null
            || pendingChange.IdentityId != identity.Id
            || !EmailProofRules.IsRedeemable(pendingChange, now)
        )
        {
            return new EmailChangeProofResult.Expired();
        }

        if (!EmailProofRules.HasCodeAttemptsLeft(pendingChange))
        {
            return new EmailChangeProofResult.TooManyWrongCodes();
        }

        if (
            !EmailProofSecrets.Matches(
                pendingChange.CodeHash,
                EmailProofSecrets.HashCode(code, browserBinding)
            )
        )
        {
            return await RecordWrongCodeAsync(pendingChange, cancellationToken);
        }

        // The tab that entered the code goes on to the client's request.
        return await ProveAsync(
            pendingChange,
            identity,
            ProofMethod.Code,
            continuesHere: true,
            now,
            cancellationToken
        );
    }

    /// <summary>
    /// The address that a link would change the email to, so that its page can ask its
    /// owner to confirm, without using the link up.
    /// </summary>
    public async Task<string?> NewEmailForLinkAsync(
        string linkToken,
        CancellationToken cancellationToken
    )
    {
        var pendingChange = await FindByLinkAsync(linkToken, cancellationToken);

        return
            pendingChange is not null
            && EmailProofRules.IsRedeemable(pendingChange, timeProvider.GetUtcNow())
            ? pendingChange.Email
            : null;
    }

    /// <summary>
    /// Takes a link back, once, in any browser, and changes the identity's email to the
    /// address it proves, unless another identity has it.
    /// </summary>
    /// <param name="browserBinding">
    /// The value of this browser's binding cookie, if it has one.
    /// </param>
    /// <param name="signedIn">The identity signed in to this browser, if any.</param>
    /// <returns>
    /// A change that continues here only in the browser that asked for it, still signed in
    /// as the identity that asked. Another browser only makes the change, and signs no
    /// one in.
    /// </returns>
    public async Task<EmailChangeProofResult> RedeemLinkAsync(
        string linkToken,
        string? browserBinding,
        IdentityUser<Guid>? signedIn,
        CancellationToken cancellationToken
    )
    {
        var now = timeProvider.GetUtcNow();
        var pendingChange = await FindByLinkAsync(linkToken, cancellationToken);
        if (pendingChange is null || !EmailProofRules.IsRedeemable(pendingChange, now))
        {
            return new EmailChangeProofResult.Expired();
        }

        var isSignedInAsIt = signedIn?.Id == pendingChange.IdentityId;
        var identity = isSignedInAsIt ? signedIn : await FindIdentityAsync(pendingChange);
        if (identity is null)
        {
            return new EmailChangeProofResult.Expired();
        }

        var isAskingBrowser =
            browserBinding is not null
            && EmailProofSecrets.Matches(
                pendingChange.BrowserBindingHash,
                EmailProofSecrets.HashBrowserBinding(browserBinding)
            );

        return await ProveAsync(
            pendingChange,
            identity,
            ProofMethod.Link,
            continuesHere: isAskingBrowser && isSignedInAsIt,
            now,
            cancellationToken
        );
    }

    /// <summary>
    /// What's become of the change that this browser asked for, which its page checks
    /// while it waits for the code, in case the link was opened instead. The first check
    /// to see the email changed, unless a tab of this browser already went on to the
    /// client's request, goes on to it.
    /// </summary>
    /// <param name="browserBinding">The value of this browser's binding cookie.</param>
    /// <param name="signedIn">The identity signed in to this browser, if any.</param>
    public async Task<EmailChangeStatus> CheckAsync(
        string browserBinding,
        IdentityUser<Guid>? signedIn,
        CancellationToken cancellationToken
    )
    {
        var now = timeProvider.GetUtcNow();
        var pendingChange = await FindByBrowserBindingAsync(browserBinding, cancellationToken);

        // Another identity signed in to this browser since it asked is as good as a
        // browser that never asked.
        if (
            pendingChange is null
            || (signedIn is not null && signedIn.Id != pendingChange.IdentityId)
        )
        {
            return new EmailChangeStatus.Expired();
        }

        if (pendingChange.UsedAt is null)
        {
            return EmailProofRules.IsRedeemable(pendingChange, now)
                ? new EmailChangeStatus.Pending()
                : new EmailChangeStatus.Expired();
        }

        var identity = signedIn ?? await FindIdentityAsync(pendingChange);
        if (identity is null)
        {
            return new EmailChangeStatus.Expired();
        }

        // Using the change and changing the email commit together, so a used change whose
        // address isn't the identity's was refused, since another identity has it.
        if (identity.NormalizedEmail != pendingChange.NormalizedEmail)
        {
            return new EmailChangeStatus.Taken();
        }

        return await TryContinueAsync(pendingChange.Id, now, cancellationToken)
            ? new EmailChangeStatus.Changed(identity, pendingChange.ReturnUrl)
            : new EmailChangeStatus.ContinuedElsewhere(identity.Email!);
    }

    // Uses the change, and changes the email, in one transaction, so that a status check
    // never sees a used change whose email hasn't changed yet. A refused address still
    // uses the change up: EF Core saves the identity within a savepoint, which it rolls
    // back to, rather than failing the transaction. Once it's committed, the old address
    // is told.
    private async Task<EmailChangeProofResult> ProveAsync(
        PendingEmailChange pendingChange,
        IdentityUser<Guid> identity,
        ProofMethod method,
        bool continuesHere,
        DateTimeOffset now,
        CancellationToken cancellationToken
    )
    {
        await using var transaction = await database.Database.BeginTransactionAsync(
            cancellationToken
        );
        if (
            !await TryUseAsync(
                pendingChange.Id,
                now,
                continuesHere,
                forCode: method == ProofMethod.Code,
                cancellationToken
            )
        )
        {
            return new EmailChangeProofResult.Expired();
        }

        var oldEmail = identity.Email!;
        var changed = await TryChangeEmailAsync(identity, pendingChange.Email);
        await transaction.CommitAsync(cancellationToken);
        if (!changed)
        {
            LogEmailTaken(logger, pendingChange.Id, identity.Id);
            return new EmailChangeProofResult.Taken();
        }

        LogEmailChanged(logger, pendingChange.Id, identity.Id, method);
        await TellOldEmailAsync(oldEmail, pendingChange, now);
        return new EmailChangeProofResult.Changed(identity, continuesHere, pendingChange.ReturnUrl);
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

    // Tells the old address that the email changed, so that its owner notices a change
    // they didn't make. The change stands whether or not it's sent. It isn't canceled with
    // the request, since the change has committed, and a browser that leaves shouldn't
    // cost the notice; `Email__Timeout` bounds the wait.
    private async Task TellOldEmailAsync(
        string oldEmail,
        PendingEmailChange pendingChange,
        DateTimeOffset changedAt
    )
    {
        var sent = await emailSender.SendAsync<EmailChangedNotice, EmailChangedNotice.Content>(
            oldEmail,
            new EmailChangedNotice.Content(pendingChange.Email, changedAt),
            CancellationToken.None
        );
        if (sent is EmailSendResult.NotSent)
        {
            LogOldEmailNotTold(logger, pendingChange.Id, pendingChange.IdentityId);
            return;
        }

        LogOldEmailTold(logger, pendingChange.Id);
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
    // one wins, and continued, if this tab goes on to the client's request. The code's
    // last wrong attempt may have happened since it was read, which stops only the code.
    private async Task<bool> TryUseAsync(
        Guid id,
        DateTimeOffset now,
        bool continuesHere,
        bool forCode,
        CancellationToken cancellationToken
    )
    {
        var used = await database
            .PendingEmailChanges.Where(change =>
                change.Id == id
                && change.UsedAt == null
                && change.SupersededAt == null
                && change.ExpiresAt > now
                && (!forCode || change.WrongCodes < EmailProofRules.MaxWrongCodes)
            )
            .ExecuteUpdateAsync(
                update =>
                {
                    update.SetProperty(change => change.UsedAt, now);
                    if (continuesHere)
                    {
                        update.SetProperty(change => change.ContinuedAt, now);
                    }
                },
                cancellationToken
            );

        return used == 1;
    }

    // Marks a used change continued, only if no tab has gone on to the client's request
    // yet, so that of two checks at once, one wins.
    private async Task<bool> TryContinueAsync(
        Guid id,
        DateTimeOffset now,
        CancellationToken cancellationToken
    )
    {
        var continued = await database
            .PendingEmailChanges.Where(change =>
                change.Id == id && change.UsedAt != null && change.ContinuedAt == null
            )
            .ExecuteUpdateAsync(
                update => update.SetProperty(change => change.ContinuedAt, now),
                cancellationToken
            );

        return continued == 1;
    }

    private Task<PendingEmailChange?> FindByLinkAsync(
        string linkToken,
        CancellationToken cancellationToken
    )
    {
        var linkHash = EmailProofSecrets.HashLinkToken(linkToken);

        return database
            .PendingEmailChanges.AsNoTracking()
            .SingleOrDefaultAsync(change => change.LinkTokenHash == linkHash, cancellationToken);
    }

    private Task<PendingEmailChange?> FindByBrowserBindingAsync(
        string browserBinding,
        CancellationToken cancellationToken
    )
    {
        var bindingHash = EmailProofSecrets.HashBrowserBinding(browserBinding);

        return database
            .PendingEmailChanges.AsNoTracking()
            .SingleOrDefaultAsync(
                change => change.BrowserBindingHash == bindingHash,
                cancellationToken
            );
    }

    // Gone only if the identity was deleted since it asked, which deletes the change too.
    private Task<IdentityUser<Guid>?> FindIdentityAsync(PendingEmailChange pendingChange) =>
        identities.FindByIdAsync(pendingChange.IdentityId.ToString());

    // In the fragment, which a browser never sends, so that the token stays out of every
    // request's URL, and so out of logs, traces, and `Referer` headers.
    private Uri LinkTo(string linkToken) =>
        new(options.Value.PublicUrl!, $"{LinkPath}#{linkToken}");

    // Counts the wrong code only while there are attempts left, so that guesses at once
    // can't take more than the limit.
    private async Task<EmailChangeProofResult> RecordWrongCodeAsync(
        PendingEmailChange pendingChange,
        CancellationToken cancellationToken
    )
    {
        var counted = await database
            .PendingEmailChanges.Where(change =>
                change.Id == pendingChange.Id && change.WrongCodes < EmailProofRules.MaxWrongCodes
            )
            .ExecuteUpdateAsync(
                update =>
                    update.SetProperty(
                        change => change.WrongCodes,
                        change => change.WrongCodes + 1
                    ),
                cancellationToken
            );
        var attemptsLeft = EmailProofRules.MaxWrongCodes - pendingChange.WrongCodes - 1;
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
        Message = "Pending email change {PendingEmailChangeId} changed the email of identity {IdentityId}, with its {Method}."
    )]
    private static partial void LogEmailChanged(
        ILogger logger,
        Guid pendingEmailChangeId,
        Guid identityId,
        ProofMethod method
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

    [LoggerMessage(
        EventId = 2206,
        Level = LogLevel.Information,
        Message = "Told the old address of pending email change {PendingEmailChangeId}'s change."
    )]
    private static partial void LogOldEmailTold(ILogger logger, Guid pendingEmailChangeId);

    [LoggerMessage(
        EventId = 2207,
        Level = LogLevel.Warning,
        Message = "Couldn't tell the old address of identity {IdentityId} that pending email change {PendingEmailChangeId} changed its email, though the change stands."
    )]
    private static partial void LogOldEmailNotTold(
        ILogger logger,
        Guid pendingEmailChangeId,
        Guid identityId
    );

    private enum ProofMethod
    {
        Link,
        Code,
    }
}

/// <summary>What becomes of a request for an email change's email.</summary>
internal abstract record EmailChangeRequestResult
{
    private EmailChangeRequestResult() { }

    /// <param name="BrowserBinding">
    /// For the asking browser's cookie, which a code needs, and which checks the change's
    /// status.
    /// </param>
    public sealed record Sent(string BrowserBinding) : EmailChangeRequestResult;

    /// <summary>The address is the identity's email already.</summary>
    public sealed record CurrentEmail : EmailChangeRequestResult;

    /// <param name="RetryAfter">How long until the address may be sent another.</param>
    public sealed record TooManyEmails(TimeSpan RetryAfter) : EmailChangeRequestResult;

    public sealed record NotSent(ProblemDetails Problem) : EmailChangeRequestResult;
}

/// <summary>What becomes of a link or a code that's brought back.</summary>
internal abstract record EmailChangeProofResult
{
    private EmailChangeProofResult() { }

    /// <param name="Identity">The identity, with its new email.</param>
    /// <param name="ContinuesHere">
    /// Whether this browser goes on to <paramref name="ReturnUrl"/>, rather than leaving
    /// it to the browser that asked.
    /// </param>
    /// <param name="ReturnUrl">Where the change was asked to return to, if anywhere.</param>
    public sealed record Changed(IdentityUser<Guid> Identity, bool ContinuesHere, string? ReturnUrl)
        : EmailChangeProofResult;

    /// <summary>
    /// The address is proven, but another identity has it, so nothing changed. The link
    /// and the code are used up all the same.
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

/// <summary>What's become of the change that a browser asked for.</summary>
internal abstract record EmailChangeStatus
{
    private EmailChangeStatus() { }

    /// <summary>Neither the link nor the code has been used yet.</summary>
    public sealed record Pending : EmailChangeStatus;

    /// <summary>
    /// The email changed, through the link, in another browser, and this browser goes on
    /// to the client's request.
    /// </summary>
    /// <param name="Identity">The identity, with its new email.</param>
    /// <param name="ReturnUrl">Where the change was asked to return to, if anywhere.</param>
    public sealed record Changed(IdentityUser<Guid> Identity, string? ReturnUrl)
        : EmailChangeStatus;

    /// <summary>
    /// The email changed, and another tab, of this browser, has gone on to the client's
    /// request.
    /// </summary>
    /// <param name="Email">The identity's new email.</param>
    public sealed record ContinuedElsewhere(string Email) : EmailChangeStatus;

    /// <summary>The address was proven, but another identity has it.</summary>
    public sealed record Taken : EmailChangeStatus;

    /// <summary>
    /// Unknown, superseded by a newer email, past its lifetime unused, or asked for by
    /// another identity than the one signed in.
    /// </summary>
    public sealed record Expired : EmailChangeStatus;
}
