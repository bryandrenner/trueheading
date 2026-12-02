using B2cStarter.Database;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.DbSeeder.DataSets;

/// <summary>
/// Users to sign in as, right after <c>mise start</c>, through Mailpit, each with an
/// identity, a personal team, an owner membership, an age attestation, and acceptances
/// of the current terms and privacy policy, so that each lands on the landing view,
/// without joining, and BusinessItems in their team. CONTRIBUTING.md lists them, so
/// update it with them.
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

    /// <summary>
    /// The BusinessItems in each demo user's team, numbered for their IDs, including drafts,
    /// each checked as the API checks what a user gives, so that a seed can't break a rule.
    /// </summary>
    public static readonly IReadOnlyList<(int Number, BusinessItemFields Fields)> Items =
    [
        (
            1,
            new BusinessItemFields(
                CanonicalId: "aurora-lamp",
                Name: "Aurora desk lamp",
                Start: new DateTimeOffset(2026, 1, 5, 9, 0, 0, TimeSpan.Zero),
                End: new DateTimeOffset(2026, 3, 31, 17, 0, 0, TimeSpan.Zero),
                Measure: "42.5",
                Rank: 1,
                Tier: "A",
                Notes: "Warm white, and dimmable.",
                Draft: false
            )
        ),
        (
            2,
            new BusinessItemFields(
                CanonicalId: "basil-kit",
                Name: "Basil grow kit",
                Start: new DateTimeOffset(2026, 2, 1, 8, 0, 0, TimeSpan.Zero),
                End: new DateTimeOffset(2026, 6, 30, 18, 0, 0, TimeSpan.Zero),
                Measure: "12.75",
                Rank: 2,
                Tier: "B",
                Notes: null,
                Draft: false
            )
        ),
        (
            3,
            new BusinessItemFields(
                CanonicalId: "cedar-bench",
                Name: "Cedar garden bench",
                Start: new DateTimeOffset(2026, 3, 15, 10, 0, 0, TimeSpan.Zero),
                End: new DateTimeOffset(2026, 9, 15, 16, 0, 0, TimeSpan.Zero),
                Measure: "310",
                Rank: 3,
                Tier: "C",
                Notes: "Assemble before delivery.\nKeep out of the rain.",
                Draft: false
            )
        ),
        (
            4,
            new BusinessItemFields(
                CanonicalId: "dune.tote_L",
                Name: "Dune tote, large",
                Start: new DateTimeOffset(2026, 4, 1, 0, 0, 0, TimeSpan.Zero),
                End: new DateTimeOffset(2026, 4, 30, 23, 59, 0, TimeSpan.Zero),
                Measure: "-0.125",
                Rank: 5,
                Tier: "A",
                Notes: null,
                Draft: false
            )
        ),
        // Drafts, with only some of their fields, which leave a gap in the ranks above.
        (
            5,
            new BusinessItemFields(
                CanonicalId: "elm-planter",
                Name: "Elm planter",
                Start: null,
                End: null,
                Measure: null,
                Rank: null,
                Tier: null,
                Notes: null,
                Draft: true
            )
        ),
        (
            6,
            new BusinessItemFields(
                CanonicalId: "fern-mister",
                Name: "Fern mister",
                Start: new DateTimeOffset(2026, 5, 1, 9, 0, 0, TimeSpan.Zero),
                End: null,
                Measure: "8.4",
                Rank: 4,
                Tier: null,
                Notes: "Waiting on the supplier's price.",
                Draft: true
            )
        ),
        // Enough more that the list has a second page, with each tier, over a range of
        // starts.
        .. Enumerable.Range(7, 24).Select(number => (number, GravelBag(number))),
    ];

    /// <summary>The device that each demo item was written on.</summary>
    public const string ItemDevice = "Mac · Safari";

    public string Name => "demo";

    public async Task ApplyAsync(SeedTarget target, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(target);

        foreach (var user in Users)
        {
            await ApplyIdentityAsync(target, user, cancellationToken);
            await ApplyUserAsync(target, user, cancellationToken);
            await ApplyItemsAsync(target, user, cancellationToken);
        }
    }

    private static BusinessItemFields GravelBag(int number)
    {
        var start = new DateTimeOffset(2026, 1, 1, 9, 0, 0, TimeSpan.Zero).AddDays(number * 7);
        return new BusinessItemFields(
            CanonicalId: $"gravel-bag-{number:D2}",
            Name: $"Gravel bag, {number} kg",
            Start: start,
            End: start.AddDays(30),
            Measure: $"{number}.25",
            Rank: number,
            Tier: "ABC"[number % 3].ToString(),
            Notes: null,
            Draft: false
        );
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
                $"{user.Email} already has an identity that isn't the demo user's. Run `mise db-reset` to start over."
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

    // As the user adds them, in their personal team.
    private static async Task ApplyItemsAsync(
        SeedTarget target,
        DemoUser user,
        CancellationToken cancellationToken
    )
    {
        foreach (var (number, fields) in Items)
        {
            var id = user.ItemId(number);
            await target.Product.UpsertAsync(
                BusinessItem.Create(
                    id,
                    user.PersonalTeamId,
                    BusinessItemContent.Parse(fields),
                    new BusinessItemWrite(SeededAt, user.UserId, ItemDevice)
                ),
                i => i.Id == id,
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

    /// <summary>The ID of the user's BusinessItem with the number.</summary>
    public Guid ItemId(int number) => Id(100 + number);

    // UUIDv7s, as every ID is, for the moment the demo data is dated, with the user's
    // number and the record's kind in their last digits.
    private Guid Id(int kind) => Guid.Parse($"019b76da-a800-7000-8000-{Number:D6}{kind:D6}");
}
