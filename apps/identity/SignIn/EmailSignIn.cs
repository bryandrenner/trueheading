using B2cStarter.Email;
using B2cStarter.Identity.EmailProofs;
using B2cStarter.IdentityStore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace B2cStarter.Identity.SignIn;

/// <summary>
/// Proves that a visitor owns an email: it emails a link and a code, then takes either
/// one back, once, within its lifetime, and returns the email's identity, creating it if
/// the email is new. Signing the browser in is the caller's.
/// </summary>
/// <remarks>
/// Asking for an email does the same work whether or not the email has an identity, and
/// never looks one up, so that neither the response nor its time says which. Identities
/// come in only once the email is proven.
/// </remarks>
internal sealed partial class EmailSignIn(
    IdentityStoreDbContext database,
    UserManager<IdentityUser<Guid>> identities,
    ILookupNormalizer normalizer,
    IEmailSender emailSender,
    TimeProvider timeProvider,
    IOptions<EmailSignInOptions> options,
    ILogger<EmailSignIn> logger
)
{
    /// <summary>The path of the link's page, in the sign-in UI.</summary>
    public const string LinkPath = "/sign-in/link";

    private static readonly TimeSpan EmailLimitWindow = TimeSpan.FromDays(1);

    /// <summary>
    /// Emails a link and a code to <paramref name="email"/>, superseding any that were
    /// sent to it before, unless it's been sent too many.
    /// </summary>
    /// <param name="returnUrl">A local URL to send the browser to once signed in.</param>
    public async Task<SignInRequestResult> RequestAsync(
        EmailAddress email,
        string? returnUrl,
        CancellationToken cancellationToken
    )
    {
        var now = timeProvider.GetUtcNow();
        var normalizedEmail = normalizer.NormalizeEmail(email.Value);

        var retryAfter = await RetryAfterIfLimitedAsync(normalizedEmail, now, cancellationToken);
        if (retryAfter is not null)
        {
            LogTooManyEmails(logger);
            return new SignInRequestResult.TooManyEmails(retryAfter.Value);
        }

        var secrets = EmailProofSecrets.New();
        var pendingSignIn = new PendingSignIn
        {
            Email = email.Value,
            NormalizedEmail = normalizedEmail,
            LinkTokenHash = EmailProofSecrets.HashLinkToken(secrets.LinkToken),
            CodeHash = EmailProofSecrets.HashCode(secrets.Code, secrets.BrowserBinding),
            BrowserBindingHash = EmailProofSecrets.HashBrowserBinding(secrets.BrowserBinding),
            ReturnUrl = returnUrl,
            RequestedAt = now,
            ExpiresAt = now + EmailProofRules.Lifetime,
        };

        // Committed only once the email is sent, so that an email that wasn't sent neither
        // supersedes the last one, nor counts towards the address's limit. Two requests at
        // once can each leave theirs working, which only means two emails to one inbox.
        await using var transaction = await database.Database.BeginTransactionAsync(
            cancellationToken
        );
        await database
            .PendingSignIns.Where(signIn =>
                signIn.NormalizedEmail == normalizedEmail
                && signIn.SupersededAt == null
                && signIn.UsedAt == null
            )
            .ExecuteUpdateAsync(
                update => update.SetProperty(signIn => signIn.SupersededAt, now),
                cancellationToken
            );
        database.PendingSignIns.Add(pendingSignIn);
        await database.SaveChangesAsync(cancellationToken);

        var sent = await emailSender.SendAsync<SignInEmail, SignInEmail.Content>(
            email.Value,
            new SignInEmail.Content(
                LinkTo(secrets.LinkToken),
                secrets.Code,
                (int)EmailProofRules.Lifetime.TotalMinutes
            ),
            cancellationToken
        );
        if (sent is EmailSendResult.NotSent notSent)
        {
            return new SignInRequestResult.NotSent(notSent.Problem);
        }

        await transaction.CommitAsync(cancellationToken);
        LogEmailSent(logger, pendingSignIn.Id);
        return new SignInRequestResult.Sent(secrets.BrowserBinding);
    }

    /// <summary>
    /// The email that a link is for, so that its page can ask its owner to confirm,
    /// without using the link up.
    /// </summary>
    public async Task<string?> EmailForLinkAsync(
        string linkToken,
        CancellationToken cancellationToken
    )
    {
        var pendingSignIn = await FindByLinkAsync(linkToken, cancellationToken);

        return
            pendingSignIn is not null
            && EmailProofRules.IsRedeemable(pendingSignIn, timeProvider.GetUtcNow())
            ? pendingSignIn.Email
            : null;
    }

    /// <summary>Takes a link back, once, and proves its email.</summary>
    public async Task<SignInProofResult> RedeemLinkAsync(
        string linkToken,
        CancellationToken cancellationToken
    )
    {
        var now = timeProvider.GetUtcNow();
        var pendingSignIn = await FindByLinkAsync(linkToken, cancellationToken);
        if (
            pendingSignIn is null
            || !EmailProofRules.IsRedeemable(pendingSignIn, now)
            || !await TryUseAsync(pendingSignIn.Id, now, cancellationToken)
        )
        {
            return new SignInProofResult.Expired();
        }

        return await ProvenAsync(pendingSignIn, SignInMethod.Link);
    }

    /// <summary>
    /// Takes a code back, once, from the browser that asked for it, and proves its email.
    /// </summary>
    /// <param name="browserBinding">The value of the asking browser's cookie.</param>
    public async Task<SignInProofResult> RedeemCodeAsync(
        string browserBinding,
        string code,
        CancellationToken cancellationToken
    )
    {
        var now = timeProvider.GetUtcNow();
        var bindingHash = EmailProofSecrets.HashBrowserBinding(browserBinding);
        var pendingSignIn = await database
            .PendingSignIns.AsNoTracking()
            .SingleOrDefaultAsync(
                signIn => signIn.BrowserBindingHash == bindingHash,
                cancellationToken
            );
        if (pendingSignIn is null || !EmailProofRules.IsRedeemable(pendingSignIn, now))
        {
            return new SignInProofResult.Expired();
        }

        if (!EmailProofRules.HasCodeAttemptsLeft(pendingSignIn))
        {
            return new SignInProofResult.TooManyWrongCodes();
        }

        if (
            !EmailProofSecrets.Matches(
                pendingSignIn.CodeHash,
                EmailProofSecrets.HashCode(code, browserBinding)
            )
        )
        {
            return await RecordWrongCodeAsync(pendingSignIn, cancellationToken);
        }

        return await TryUseAsync(pendingSignIn.Id, now, cancellationToken, forCode: true)
            ? await ProvenAsync(pendingSignIn, SignInMethod.Code)
            : new SignInProofResult.Expired();
    }

    // When a request may next be made, if the address has been sent its limit of emails
    // in the window.
    private async Task<TimeSpan?> RetryAfterIfLimitedAsync(
        string normalizedEmail,
        DateTimeOffset now,
        CancellationToken cancellationToken
    )
    {
        var limit = options.Value.EmailsPerAddressPerDay;
        var windowStart = now - EmailLimitWindow;
        var recent = await database
            .PendingSignIns.Where(signIn =>
                signIn.NormalizedEmail == normalizedEmail && signIn.RequestedAt > windowStart
            )
            .OrderByDescending(signIn => signIn.RequestedAt)
            .Select(signIn => signIn.RequestedAt)
            .Take(limit)
            .ToListAsync(cancellationToken);

        // Once the oldest of the latest `limit` leaves the window, there's room for one.
        return recent.Count < limit ? null : recent[^1] + EmailLimitWindow - now;
    }

    private Task<PendingSignIn?> FindByLinkAsync(
        string linkToken,
        CancellationToken cancellationToken
    )
    {
        var linkHash = EmailProofSecrets.HashLinkToken(linkToken);

        return database
            .PendingSignIns.AsNoTracking()
            .SingleOrDefaultAsync(signIn => signIn.LinkTokenHash == linkHash, cancellationToken);
    }

    // Marks the sign-in used, only if it still can be, so that of two requests at once,
    // one wins. The code's last wrong attempt may have happened since it was read.
    private async Task<bool> TryUseAsync(
        Guid id,
        DateTimeOffset now,
        CancellationToken cancellationToken,
        bool forCode = false
    )
    {
        var used = await database
            .PendingSignIns.Where(signIn =>
                signIn.Id == id
                && signIn.UsedAt == null
                && signIn.SupersededAt == null
                && signIn.ExpiresAt > now
                && (!forCode || signIn.WrongCodes < EmailProofRules.MaxWrongCodes)
            )
            .ExecuteUpdateAsync(
                update => update.SetProperty(signIn => signIn.UsedAt, now),
                cancellationToken
            );

        return used == 1;
    }

    // Counts the wrong code only while there are attempts left, so that guesses at once
    // can't take more than the limit.
    private async Task<SignInProofResult> RecordWrongCodeAsync(
        PendingSignIn pendingSignIn,
        CancellationToken cancellationToken
    )
    {
        var counted = await database
            .PendingSignIns.Where(signIn =>
                signIn.Id == pendingSignIn.Id && signIn.WrongCodes < EmailProofRules.MaxWrongCodes
            )
            .ExecuteUpdateAsync(
                update =>
                    update.SetProperty(
                        signIn => signIn.WrongCodes,
                        signIn => signIn.WrongCodes + 1
                    ),
                cancellationToken
            );
        var attemptsLeft = EmailProofRules.MaxWrongCodes - pendingSignIn.WrongCodes - 1;
        LogWrongCode(logger, pendingSignIn.Id, attemptsLeft);

        return counted == 1 && attemptsLeft > 0
            ? new SignInProofResult.WrongCode(attemptsLeft)
            : new SignInProofResult.TooManyWrongCodes();
    }

    private async Task<SignInProofResult> ProvenAsync(
        PendingSignIn pendingSignIn,
        SignInMethod method
    )
    {
        var identity = await FindOrCreateIdentityAsync(pendingSignIn.Email);
        LogProven(logger, pendingSignIn.Id, identity.Id, method);

        return new SignInProofResult.Proven(identity, pendingSignIn.ReturnUrl);
    }

    private async Task<IdentityUser<Guid>> FindOrCreateIdentityAsync(string email)
    {
        var identity = await identities.FindByEmailAsync(email);
        if (identity is not null)
        {
            return identity;
        }

        identity = new IdentityUser<Guid>
        {
            UserName = email,
            Email = email,
            EmailConfirmed = true,
        };
        try
        {
            var created = await identities.CreateAsync(identity);
            if (created.Succeeded)
            {
                LogIdentityCreated(logger, identity.Id);
                return identity;
            }

            if (!created.Errors.Any(error => IsDuplicate(error.Code)))
            {
                throw new InvalidOperationException(
                    $"An identity couldn't be created for a proven email: {string.Join(" ", created.Errors.Select(error => error.Code))}"
                );
            }
        }
        catch (DbUpdateException)
        {
            // The database's unique index caught what Identity's check didn't, since
            // another proof of the same email created it in between. Detached, so that no
            // later save in this scope tries to insert it again.
            database.Entry(identity).State = EntityState.Detached;
        }

        // Another proof of the same email, at the same time, created it first.
        return await identities.FindByEmailAsync(email)
            ?? throw new InvalidOperationException(
                "An identity for a proven email was neither created nor found."
            );
    }

    private static bool IsDuplicate(string code) =>
        code
            is nameof(IdentityErrorDescriber.DuplicateEmail)
                or nameof(IdentityErrorDescriber.DuplicateUserName);

    // In the fragment, which a browser never sends, so that the token stays out of every
    // request's URL, and so out of logs, traces, and `Referer` headers.
    private Uri LinkTo(string linkToken) =>
        new(options.Value.PublicUrl!, $"{LinkPath}#{linkToken}");

    [LoggerMessage(
        EventId = 2001,
        Level = LogLevel.Information,
        Message = "Sent the email for pending sign-in {PendingSignInId}."
    )]
    private static partial void LogEmailSent(ILogger logger, Guid pendingSignInId);

    [LoggerMessage(
        EventId = 2002,
        Level = LogLevel.Warning,
        Message = "Refused to send a sign-in email to an address that has been sent its limit for the day."
    )]
    private static partial void LogTooManyEmails(ILogger logger);

    [LoggerMessage(
        EventId = 2003,
        Level = LogLevel.Warning,
        Message = "A wrong code was entered for pending sign-in {PendingSignInId}, which has {AttemptsLeft} attempts left."
    )]
    private static partial void LogWrongCode(
        ILogger logger,
        Guid pendingSignInId,
        int attemptsLeft
    );

    [LoggerMessage(
        EventId = 2004,
        Level = LogLevel.Information,
        Message = "Pending sign-in {PendingSignInId} proved the email of identity {IdentityId}, with its {Method}."
    )]
    private static partial void LogProven(
        ILogger logger,
        Guid pendingSignInId,
        Guid identityId,
        SignInMethod method
    );

    [LoggerMessage(
        EventId = 2005,
        Level = LogLevel.Information,
        Message = "Created identity {IdentityId}, for a newly proven email."
    )]
    private static partial void LogIdentityCreated(ILogger logger, Guid identityId);

    private enum SignInMethod
    {
        Link,
        Code,
    }
}

/// <summary>What becomes of a request for a sign-in email.</summary>
internal abstract record SignInRequestResult
{
    private SignInRequestResult() { }

    /// <param name="BrowserBinding">For the asking browser's cookie, which a code needs.</param>
    public sealed record Sent(string BrowserBinding) : SignInRequestResult;

    /// <param name="RetryAfter">How long until the address may be sent another.</param>
    public sealed record TooManyEmails(TimeSpan RetryAfter) : SignInRequestResult;

    public sealed record NotSent(ProblemDetails Problem) : SignInRequestResult;
}

/// <summary>What becomes of a link or a code that's brought back.</summary>
internal abstract record SignInProofResult
{
    private SignInProofResult() { }

    /// <param name="ReturnUrl">Where the sign-in was asked to return to, if anywhere.</param>
    public sealed record Proven(IdentityUser<Guid> Identity, string? ReturnUrl) : SignInProofResult;

    /// <summary>
    /// Unknown, used, superseded by a newer email, or past its lifetime, which the visitor
    /// answers the same way, by asking for a new email.
    /// </summary>
    public sealed record Expired : SignInProofResult;

    public sealed record WrongCode(int AttemptsLeft) : SignInProofResult;

    public sealed record TooManyWrongCodes : SignInProofResult;
}
