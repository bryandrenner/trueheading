using B2cStarter.Database;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.DbSeeder.DataSets;

/// <summary>
/// Users to sign in as, right after <c>mise start</c>, through Mailpit, each with an
/// identity, a personal team, an owner membership, an age attestation, and acceptances
/// of the current terms and privacy policy, so that each lands on the landing view,
/// without joining, and BusinessItems in their team, some in its trash, and some with
/// subitems. CONTRIBUTING.md lists them, so update it with them.
/// </summary>
internal sealed class DemoDataSet : IDataSet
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
        // A draft of the next version of a finished item, with its canonical ID and rank,
        // which a draft may share, and without the tier that it hasn't settled.
        (
            33,
            new BusinessItemFields(
                CanonicalId: "basil-kit",
                Name: "Basil grow kit, with a timer",
                Start: new DateTimeOffset(2026, 7, 1, 8, 0, 0, TimeSpan.Zero),
                End: new DateTimeOffset(2026, 12, 31, 18, 0, 0, TimeSpan.Zero),
                Measure: "15.5",
                Rank: 2,
                Tier: null,
                Notes: "Replaces the kit once the timers arrive.",
                Draft: true
            )
        ),
    ];

    /// <summary>
    /// The BusinessItems in each demo user's trash, numbered 31, 32, and 34, which no item
    /// in <see cref="Items"/> has, with when each was deleted. One has the rank that the
    /// finished items above leave free, so that adding an item with it shows that the trash
    /// holds nothing unique. Another has a finished item's rank, so that restoring it is
    /// refused, and it can be restored as a draft instead.
    /// </summary>
    public static readonly IReadOnlyList<(
        int Number,
        BusinessItemFields Fields,
        DateTimeOffset DeletedAt
    )> TrashedItems =
    [
        (
            31,
            new BusinessItemFields(
                CanonicalId: "hazel-crate",
                Name: "Hazel storage crate",
                Start: new DateTimeOffset(2026, 2, 10, 9, 0, 0, TimeSpan.Zero),
                End: new DateTimeOffset(2026, 5, 10, 17, 0, 0, TimeSpan.Zero),
                Measure: "18",
                Rank: 6,
                Tier: "B",
                Notes: "Discontinued by the supplier.",
                Draft: false
            ),
            new DateTimeOffset(2026, 1, 3, 15, 30, 0, TimeSpan.Zero)
        ),
        (
            32,
            new BusinessItemFields(
                CanonicalId: "iris-vase",
                Name: "Iris bud vase",
                Start: null,
                End: null,
                Measure: null,
                Rank: null,
                Tier: null,
                Notes: null,
                Draft: true
            ),
            new DateTimeOffset(2026, 1, 2, 11, 0, 0, TimeSpan.Zero)
        ),
        (
            34,
            new BusinessItemFields(
                CanonicalId: "juniper-shelf",
                Name: "Juniper wall shelf",
                Start: new DateTimeOffset(2026, 3, 1, 9, 0, 0, TimeSpan.Zero),
                End: new DateTimeOffset(2026, 9, 1, 17, 0, 0, TimeSpan.Zero),
                Measure: "24",
                Rank: 3,
                Tier: "A",
                Notes: "Its rank went to the cedar bench while it was in the trash.",
                Draft: false
            ),
            new DateTimeOffset(2026, 1, 4, 10, 0, 0, TimeSpan.Zero)
        ),
    ];

    /// <summary>
    /// The subitems of each demo user's BusinessItems, numbered for their IDs, each with the
    /// number of its business item, in <see cref="Items"/> or <see cref="TrashedItems"/>,
    /// and checked as the API checks what a user gives. Two business items each have a
    /// subitem with one canonical ID and month, which only a subitem of the same business
    /// item can't share. A draft has one too, at its own address. A subitem draft, which has
    /// no canonical ID yet, has a month that a finished subitem of its business item has,
    /// which only finishing it refuses. The hazel crate, in the trash, has some, which show
    /// read-only there, until it's restored.
    /// </summary>
    public static readonly IReadOnlyList<(
        int Number,
        int ItemNumber,
        SubitemFields Fields
    )> Subitems =
    [
        (1, 1, new SubitemFields("january-batch", "January batch", "2026-01", Draft: false)),
        (2, 1, new SubitemFields("february-batch", "February batch", "2026-02", Draft: false)),
        (3, 1, new SubitemFields("march-restock", "March restock", "2026-03", Draft: false)),
        (4, 2, new SubitemFields("march-restock", "March seedlings", "2026-03", Draft: false)),
        (5, 2, new SubitemFields("june-harvest", "June harvest", "2026-06", Draft: false)),
        (6, 3, new SubitemFields("spring-delivery", "Spring delivery", "2026-04", Draft: false)),
        (7, 6, new SubitemFields("may-sample", "May sample", "2026-05", Draft: false)),
        (8, 1, new SubitemFields(null, "Second March batch", "2026-03", Draft: true)),
        (11, 31, new SubitemFields("february-crates", "February crates", "2026-02", Draft: false)),
        (12, 31, new SubitemFields("march-crates", "March crates", "2026-03", Draft: false)),
    ];

    /// <summary>
    /// The subitems in the subitem trash of each demo user's BusinessItems, numbered apart
    /// from those in <see cref="Subitems"/>, with when each was deleted. One has a month that
    /// no other subitem of its business item has, so that it's restored as it was. Another
    /// has a finished subitem's month, so that restoring it is refused, and it can be
    /// restored as a draft instead. One is the hazel crate's, deleted before the crate was,
    /// so that restoring the crate shows that its subitem trash comes back too.
    /// </summary>
    public static readonly IReadOnlyList<(
        int Number,
        int ItemNumber,
        SubitemFields Fields,
        DateTimeOffset DeletedAt
    )> TrashedSubitems =
    [
        (
            9,
            1,
            new SubitemFields("december-batch", "December batch", "2025-12", Draft: false),
            new DateTimeOffset(2026, 1, 5, 9, 0, 0, TimeSpan.Zero)
        ),
        (
            10,
            1,
            new SubitemFields("early-march-batch", "Early March batch", "2026-03", Draft: false),
            new DateTimeOffset(2026, 1, 6, 14, 0, 0, TimeSpan.Zero)
        ),
        (
            13,
            31,
            new SubitemFields("january-crates", "January crates", "2026-01", Draft: false),
            new DateTimeOffset(2026, 1, 2, 16, 0, 0, TimeSpan.Zero)
        ),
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
                $"{user.Email} already has an identity that isn't the demo user's. To start over, stop `mise start`, run `mise drop-db`, then run `mise start` again."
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

    // As the user adds them, in their personal team, and their subitems, then deletes the
    // subitem trash's, then the trash's, since a business item in the trash takes no new
    // subitem. Each is upserted once it's as it ends, since upserting copies its values.
    private static async Task ApplyItemsAsync(
        SeedTarget target,
        DemoUser user,
        CancellationToken cancellationToken
    )
    {
        var items = new Dictionary<int, BusinessItem>();
        foreach (var (number, fields) in Items)
        {
            items[number] = CreateItem(user, number, fields);
        }

        foreach (var (number, fields, _) in TrashedItems)
        {
            items[number] = CreateItem(user, number, fields);
        }

        var subitems = new List<Subitem>();
        foreach (var (number, itemNumber, fields) in Subitems)
        {
            subitems.Add(CreateSubitem(user, number, items[itemNumber], fields));
        }

        foreach (var (number, itemNumber, fields, deletedAt) in TrashedSubitems)
        {
            var subitem = CreateSubitem(user, number, items[itemNumber], fields);
            subitem.Trash(new SubitemWrite(deletedAt, user.UserId, ItemDevice));
            subitems.Add(subitem);
        }

        foreach (var (number, _, deletedAt) in TrashedItems)
        {
            items[number].Trash(new BusinessItemWrite(deletedAt, user.UserId, ItemDevice));
        }

        foreach (var item in items.Values)
        {
            var id = item.Id;
            await target.Product.UpsertAsync(item, i => i.Id == id, cancellationToken);
        }

        foreach (var subitem in subitems)
        {
            var id = subitem.Id;
            await target.Product.UpsertAsync(subitem, s => s.Id == id, cancellationToken);
        }
    }

    private static BusinessItem CreateItem(DemoUser user, int number, BusinessItemFields fields) =>
        BusinessItem.Create(
            user.ItemId(number),
            user.PersonalTeamId,
            BusinessItemContent.Parse(fields),
            new BusinessItemWrite(SeededAt, user.UserId, ItemDevice)
        );

    private static Subitem CreateSubitem(
        DemoUser user,
        int number,
        BusinessItem item,
        SubitemFields fields
    ) =>
        Subitem.Create(
            user.SubitemId(number),
            item,
            SubitemContent.Parse(fields),
            new SubitemWrite(SeededAt, user.UserId, ItemDevice)
        );
}

/// <summary>
/// A demo user, whose records' IDs are fixed by their number, so that they're the same
/// on every workstation, and seeding finds them again.
/// </summary>
/// <param name="Number">Unique among the demo users.</param>
/// <param name="Email">At <c>example.test</c>, which no one can receive email at.</param>
/// <param name="DisplayName">Trimmed and normalized to NFC, as joining stores it.</param>
internal sealed record DemoUser(int Number, string Email, string DisplayName)
{
    /// <summary>The identity's ID, which is the OIDC <c>sub</c>.</summary>
    public Guid IdentityId => Id(1);

    public Guid UserId => Id(2);

    public Guid PersonalTeamId => Id(3);

    public Guid MembershipId => Id(4);

    /// <summary>The ID of the user's BusinessItem with the number.</summary>
    public Guid ItemId(int number) => Id(100 + number);

    /// <summary>The ID of the user's subitem with the number.</summary>
    public Guid SubitemId(int number) => Id(200 + number);

    // UUIDv7s, as every ID is, for the moment the demo data is dated, with the user's
    // number and the record's kind in their last digits.
    private Guid Id(int kind) => Guid.Parse($"019b76da-a800-7000-8000-{Number:D6}{kind:D6}");
}
