using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;

namespace B2cStarter.Api.Joining;

/// <summary>
/// The product's users, by the subject of their identity: joining, which creates a user,
/// their personal team, and their owner membership, accepting newer versions of the terms
/// and the privacy policy, and finding a caller who may use the product.
/// </summary>
internal sealed partial class JoinedUsers(
    ProductDbContext database,
    IOptions<JoinOptions> options,
    TimeProvider clock,
    ILogger<JoinedUsers> logger
)
{
    private JoinOptions Options => options.Value;

    /// <summary>What joining asks of the identity, and what it has done.</summary>
    public async Task<JoinStatus> StatusAsync(string subject, CancellationToken cancellationToken)
    {
        var termsVersion = Options.TermsVersion;
        var privacyPolicyVersion = Options.PrivacyPolicyVersion;
        var user = await database
            .Users.AsNoTracking()
            .Where(u => u.Subject == subject)
            .Select(u => new
            {
                TermsAccepted = u.LegalAcceptances.Any(a =>
                    a.Document == LegalDocument.Terms && a.Version == termsVersion
                ),
                PrivacyPolicyAccepted = u.LegalAcceptances.Any(a =>
                    a.Document == LegalDocument.PrivacyPolicy && a.Version == privacyPolicyVersion
                ),
            })
            .SingleOrDefaultAsync(cancellationToken);

        return new JoinStatus(
            Joined: user is not null,
            MinimumAge: Options.MinimumAge,
            Terms: new LegalDocumentStatus(
                Options.TermsVersion,
                Options.TermsUrl,
                user?.TermsAccepted ?? false
            ),
            PrivacyPolicy: new LegalDocumentStatus(
                Options.PrivacyPolicyVersion,
                Options.PrivacyPolicyUrl,
                user?.PrivacyPolicyAccepted ?? false
            ),
            HomepageUrl: Options.HomepageUrl
        );
    }

    /// <summary>
    /// The identity's user, once they've joined and accepted the current versions, which
    /// they need to use the product.
    /// </summary>
    public Task<User?> FindJoinedAsync(string subject, CancellationToken cancellationToken)
    {
        var termsVersion = Options.TermsVersion;
        var privacyPolicyVersion = Options.PrivacyPolicyVersion;
        return database
            .Users.AsNoTracking()
            .Where(u =>
                u.Subject == subject
                && u.LegalAcceptances.Any(a =>
                    a.Document == LegalDocument.Terms && a.Version == termsVersion
                )
                && u.LegalAcceptances.Any(a =>
                    a.Document == LegalDocument.PrivacyPolicy && a.Version == privacyPolicyVersion
                )
            )
            .SingleOrDefaultAsync(cancellationToken);
    }

    /// <summary>
    /// Creates the identity's user, their personal team, and their owner membership, with
    /// the attestation and the acceptances, all or none, in the caller's transaction,
    /// unless they've joined already, when it creates nothing. It acts in the new team, to
    /// create it, so the caller then sets the team that the user acts in.
    /// </summary>
    /// <returns>Their user, and whether this created it.</returns>
    /// <exception cref="InvalidOperationException">No transaction is open.</exception>
    public async Task<(User User, bool Created)> JoinAsync(
        string subject,
        DisplayName displayName,
        CancellationToken cancellationToken
    )
    {
        var existing = await FindAsync(subject, cancellationToken);
        if (existing is not null)
        {
            return (existing, false);
        }

        var now = clock.GetUtcNow();
        var user = new User
        {
            Id = Guid.CreateVersion7(now),
            Subject = subject,
            DisplayName = displayName.Value,
            AttestedMinimumAge = Options.MinimumAge,
            AgeAttestedAt = now,
            JoinedAt = now,
        };
        var personalTeam = new Team { Id = Guid.CreateVersion7(now), CreatedAt = now };
        database.Users.Add(user);
        database.Teams.Add(personalTeam);
        database.Memberships.Add(
            new Membership
            {
                Id = Guid.CreateVersion7(now),
                TeamId = personalTeam.Id,
                UserId = user.Id,
                Role = TeamRole.Owner,
                CreatedAt = now,
            }
        );
        AddAcceptances(user.Id, [LegalDocument.Terms, LegalDocument.PrivacyPolicy], now);

        // The team's rows go in only as the team's.
        await database.ActAsync(user.Id, personalTeam.Id, cancellationToken);

        try
        {
            // One call, so one savepoint in the caller's transaction: all of it, or none.
            await database.SaveChangesAsync(cancellationToken);
            return (user, true);
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            // Another request joined the same identity first.
            LogJoinRaceLost(logger, subject);
            database.ChangeTracker.Clear();
            return (
                await FindAsync(subject, cancellationToken)
                    ?? throw new InvalidOperationException(
                        "Joining clashed with a user that isn't there.",
                        exception
                    ),
                false
            );
        }
    }

    /// <summary>
    /// Records the user's acceptance of the documents' current versions, keeping their
    /// earlier acceptances. Accepting a version again records nothing more.
    /// </summary>
    /// <returns>Whether the identity has a user, without which nothing is recorded.</returns>
    public async Task<bool> AcceptAsync(
        string subject,
        IReadOnlyList<LegalDocument> documents,
        CancellationToken cancellationToken
    )
    {
        var user = await FindAsync(subject, cancellationToken);
        if (user is null)
        {
            return false;
        }

        var now = clock.GetUtcNow();
        foreach (var document in documents)
        {
            var version = Options.CurrentVersion(document);
            var accepted = await database.LegalAcceptances.AnyAsync(
                a => a.UserId == user.Id && a.Document == document && a.Version == version,
                cancellationToken
            );
            if (!accepted)
            {
                AddAcceptances(user.Id, [document], now);
            }
        }

        try
        {
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (IsUniqueViolation(exception))
        {
            // Another request accepted the same version first.
            LogAcceptanceRaceLost(logger, user.Id);
            database.ChangeTracker.Clear();
        }

        return true;
    }

    private Task<User?> FindAsync(string subject, CancellationToken cancellationToken) =>
        database
            .Users.AsNoTracking()
            .SingleOrDefaultAsync(u => u.Subject == subject, cancellationToken);

    private void AddAcceptances(
        Guid userId,
        IEnumerable<LegalDocument> documents,
        DateTimeOffset now
    )
    {
        foreach (var document in documents)
        {
            database.LegalAcceptances.Add(
                new LegalAcceptance
                {
                    Id = Guid.CreateVersion7(now),
                    UserId = userId,
                    Document = document,
                    Version = Options.CurrentVersion(document),
                    AcceptedAt = now,
                }
            );
        }
    }

    private static bool IsUniqueViolation(DbUpdateException exception) =>
        exception.InnerException
            is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation };

    [LoggerMessage(
        EventId = 1201,
        Level = LogLevel.Debug,
        Message = "Another request joined identity {Subject} first, so this one created nothing."
    )]
    private static partial void LogJoinRaceLost(ILogger logger, string subject);

    [LoggerMessage(
        EventId = 1202,
        Level = LogLevel.Debug,
        Message = "Another request recorded user {UserId}'s acceptance first, so this one recorded nothing."
    )]
    private static partial void LogAcceptanceRaceLost(ILogger logger, Guid userId);
}
