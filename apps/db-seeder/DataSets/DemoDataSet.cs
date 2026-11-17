using B2cStarter.Database;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.DbSeeder.DataSets;

/// <summary>
/// Users to sign in as, right after <c>just start</c>, through Mailpit, each with an
/// identity, a personal team, an owner membership, an age attestation, and acceptances
/// of the current terms and privacy policy, so that each lands on the landing view,
/// without joining. CONTRIBUTING.md lists them, so update it with them.
/// </summary>
public sealed class DemoDataSet : IDataSet
{
    /// <summary>
    /// When every demo record is dated, rather than when it's seeded, so that seeding
    /// again changes nothing.
    /// </summary>
    public static readonly DateTimeOffset SeededAt = new(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);

    /// <summary>The demo users, each numbered for the IDs of their records.</summary>
    public static readonly IReadOnlyList<DemoUser> Users =
    [
        new(1, "amara@example.test", "Amara Okafor"),
        new(2, "kenji@example.test", "Kenji Watanabe"),
        new(3, "lucia@example.test", "Lucía Hernández"),
    ];

    public string Name => "demo";

    public async Task ApplyAsync(SeedTarget target, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(target);

        foreach (var user in Users)
        {
            await ApplyIdentityAsync(target, user, cancellationToken);
            await ApplyUserAsync(target, user, cancellationToken);
        }
    }

    // As the identity host creates an identity once its email is proven, with the email
    // as its username.
    private static async Task ApplyIdentityAsync(
        SeedTarget target,
        DemoUser user,
        CancellationToken cancellationToken
    )
    {
        var normalizer = new UpperInvariantLookupNormalizer();
        var normalizedEmail = normalizer.NormalizeEmail(user.Email);

        // Such as when someone signed up with the address before it was seeded.
        var other = await target
            .Identity.Users.AsNoTracking()
            .AnyAsync(
                identity =>
                    identity.NormalizedEmail == normalizedEmail && identity.Id != user.IdentityId,
                cancellationToken
            );
        if (other)
        {
            throw new InvalidOperationException(
                $"{user.Email} already has an identity that isn't the demo user's. Run `just db-reset` to start over."
            );
        }

        // The stamps are the identity's ID, rather than random, so that seeding again
        // changes neither, which would sign the demo user out.
        var stamp = user.IdentityId.ToString("N");
        await target.Identity.UpsertAsync(
            new IdentityUser<Guid>
            {
                Id = user.IdentityId,
                UserName = user.Email,
                NormalizedUserName = normalizer.NormalizeName(user.Email),
                Email = user.Email,
                NormalizedEmail = normalizedEmail,
                EmailConfirmed = true,
                SecurityStamp = stamp,
                ConcurrencyStamp = stamp,
                LockoutEnabled = true,
            },
            identity => identity.Id == user.IdentityId,
            cancellationToken
        );
    }

    // As the API joins a user.
    private static async Task ApplyUserAsync(
        SeedTarget target,
        DemoUser user,
        CancellationToken cancellationToken
    )
    {
        var product = target.Product;
        await product.UpsertAsync(
            new User
            {
                Id = user.UserId,
                Subject = user.IdentityId.ToString(),
                DisplayName = user.DisplayName,
                AttestedMinimumAge = target.Join.MinimumAge,
                AgeAttestedAt = SeededAt,
                JoinedAt = SeededAt,
            },
            u => u.Id == user.UserId,
            cancellationToken
        );
        await product.UpsertAsync(
            new Team { Id = user.PersonalTeamId, CreatedAt = SeededAt },
            t => t.Id == user.PersonalTeamId,
            cancellationToken
        );
        await product.UpsertAsync(
            new Membership
            {
                Id = user.MembershipId,
                TeamId = user.PersonalTeamId,
                UserId = user.UserId,
                Role = TeamRole.Owner,
                CreatedAt = SeededAt,
            },
            m => m.Id == user.MembershipId,
            cancellationToken
        );

        // Keyed by the version, so that a newer one is accepted beside the earlier ones,
        // as the API records it.
        foreach (
            var (document, version) in new[]
            {
                (LegalDocument.Terms, target.Join.TermsVersion),
                (LegalDocument.PrivacyPolicy, target.Join.PrivacyPolicyVersion),
            }
        )
        {
            await product.AddIfMissingAsync(
                new LegalAcceptance
                {
                    Id = Guid.CreateVersion7(SeededAt),
                    UserId = user.UserId,
                    Document = document,
                    Version = version,
                    AcceptedAt = SeededAt,
                },
                a => a.UserId == user.UserId && a.Document == document && a.Version == version,
                cancellationToken
            );
        }
    }
}

/// <summary>
/// A demo user, whose records' IDs are fixed by their number, so that they're the same
/// on every workstation, and seeding finds them again.
/// </summary>
/// <param name="Number">Unique among the demo users.</param>
/// <param name="Email">At <c>example.test</c>, which no one can receive email at.</param>
/// <param name="DisplayName">Trimmed and normalized to NFC, as joining stores it.</param>
public sealed record DemoUser(int Number, string Email, string DisplayName)
{
    /// <summary>The identity's ID, which is the OIDC <c>sub</c>.</summary>
    public Guid IdentityId => Id(1);

    public Guid UserId => Id(2);

    public Guid PersonalTeamId => Id(3);

    public Guid MembershipId => Id(4);

    // UUIDv7s, as every ID is, for the moment the demo data is dated, with the user's
    // number and the record's kind in their last digits.
    private Guid Id(int kind) => Guid.Parse($"019b76da-a800-7000-8000-{Number:D6}{kind:D6}");
}
