using B2cStarter.Database;
using B2cStarter.DbSeeder.DataSets;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Storage;

namespace B2cStarter.DbSeeder.Database.Tests;

/// <summary>
/// The demo data set, applied as the DB seeder applies it, once and again. The
/// end-to-end tests sign in as a demo user, which shows that the identity host and the
/// API accept what it seeds.
/// </summary>
public sealed class DemoDataSetTests(SeederDatabaseServer server) : IAsyncLifetime
{
    private readonly SeederDatabaseFixture _database = new(server);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task Seeding_GivesEachDemoUserAnIdentity_WithAProvenEmail()
    {
        await _database.SeedAsync();

        await using var identity = _database.NewIdentityContext();
        var identities = await identity.Users.ToListAsync(CancellationToken);
        Assert.Equal(DemoDataSet.Users.Count, identities.Count);
        foreach (var demoUser in DemoDataSet.Users)
        {
            var seeded = Assert.Single(identities, i => i.Id == demoUser.IdentityId);
            Assert.Equal(demoUser.Email, seeded.Email);
            Assert.Equal(demoUser.Email, seeded.UserName);
            Assert.EndsWith("@example.test", seeded.Email, StringComparison.Ordinal);
            Assert.Equal(
                new UpperInvariantLookupNormalizer().NormalizeEmail(demoUser.Email),
                seeded.NormalizedEmail
            );
            Assert.True(seeded.EmailConfirmed);
        }
    }

    [Fact]
    public async Task Seeding_JoinsEachDemoUser_AsOwnerOfTheirPersonalTeam()
    {
        await _database.SeedAsync();

        var join = SeederDatabaseFixture.CurrentJoinRequirements;
        await using var product = _database.NewProductContext();
        // Across every team, as no team is set.
        var users = await product
            .Users.IgnoreQueryFilters([Tenancy.TeamFilter])
            .Include(u => u.Memberships)
            .Include(u => u.LegalAcceptances)
            .ToListAsync(CancellationToken);
        Assert.Equal(DemoDataSet.Users.Count, users.Count);
        foreach (var demoUser in DemoDataSet.Users)
        {
            var user = Assert.Single(users, u => u.Subject == demoUser.IdentityId.ToString());
            Assert.Equal(demoUser.DisplayName, user.DisplayName);
            Assert.Equal(join.MinimumAge, user.AttestedMinimumAge);

            var membership = Assert.Single(user.Memberships);
            Assert.Equal(TeamRole.Owner, membership.Role);
            Assert.Equal(demoUser.PersonalTeamId, membership.TeamId);

            Assert.Equal(
                [
                    (LegalDocument.Terms, join.TermsVersion),
                    (LegalDocument.PrivacyPolicy, join.PrivacyPolicyVersion),
                ],
                user.LegalAcceptances.Select(a => (a.Document, a.Version)).OrderBy(a => a.Document)
            );
        }
    }

    [Fact]
    public async Task Seeding_GivesEachDemoUserBusinessItems_InTheirTeam_WrittenByThem()
    {
        await _database.SeedAsync();

        await using var product = _database.NewProductContext();
        // Across every team, as no team is set.
        var items = await product
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .ToListAsync(CancellationToken);
        Assert.Equal(
            DemoDataSet.Users.Count * (DemoDataSet.Items.Count + DemoDataSet.TrashedItems.Count),
            items.Count
        );
        foreach (var demoUser in DemoDataSet.Users)
        {
            var theirs = items
                .Where(i => i.TeamId == demoUser.PersonalTeamId && !i.IsInTrash)
                .ToList();
            var trashed = items
                .Where(i => i.TeamId == demoUser.PersonalTeamId && i.IsInTrash)
                .ToList();
            Assert.Equal(
                DemoDataSet.Items.Select(i => i.Fields.CanonicalId).Order(),
                theirs.Select(i => i.CanonicalId).Order()
            );
            Assert.Equal(
                DemoDataSet
                    .TrashedItems.Select(i => (i.Fields.CanonicalId, (DateTimeOffset?)i.DeletedAt))
                    .Order(),
                trashed.Select(i => ((string?)i.CanonicalId, i.DeletedAt)).Order()
            );
            // So that the demo shows drafts beside complete items.
            Assert.Contains(theirs, item => item.IsDraft && item.Tier is null);
            Assert.Contains(theirs, item => !item.IsDraft);
            // So that the demo shows that a draft may share a finished item's canonical ID.
            Assert.Contains(
                theirs,
                draft =>
                    draft.IsDraft
                    && theirs.Any(finished =>
                        !finished.IsDraft && finished.CanonicalId == draft.CanonicalId
                    )
            );
            // So that the demo shows loading more than the list's first page, of 25.
            Assert.True(theirs.Count > 25);
            // So that adding an item with a trashed one's rank shows that the trash holds nothing
            // unique.
            Assert.Contains(
                trashed,
                t => t.Rank is not null && !theirs.Any(item => item.Rank == t.Rank)
            );
            // So that the demo shows restoring an item whose rank a finished item has now, as
            // a draft.
            Assert.Contains(
                trashed,
                t =>
                    !t.IsDraft
                    && theirs.Any(item => !item.IsDraft && item.Rank == t.Rank)
                    && !theirs.Any(item => item.CanonicalId == t.CanonicalId)
            );
            Assert.All(
                theirs.Concat(trashed),
                item =>
                {
                    Assert.Equal(demoUser.UserId, item.CreatedBy);
                    Assert.Equal(demoUser.UserId, item.UpdatedBy);
                    Assert.Equal(DemoDataSet.ItemDevice, item.CreatedDevice);
                }
            );
        }
    }

    [Fact]
    public async Task Seeding_GivesEachDemoUsersBusinessItemsSubitems_InTheirTeam_WrittenByThem()
    {
        await _database.SeedAsync();

        await using var product = _database.NewProductContext();
        // Across every team, as no team is set.
        var subitems = await product
            .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .ToListAsync(CancellationToken);
        var items = await product
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .ToListAsync(CancellationToken);
        var perUser = DemoDataSet.Subitems.Count + DemoDataSet.TrashedSubitems.Count;
        Assert.Equal(DemoDataSet.Users.Count * perUser, subitems.Count);
        foreach (var demoUser in DemoDataSet.Users)
        {
            var theirs = subitems.Where(s => s.TeamId == demoUser.PersonalTeamId).ToList();
            Assert.Equal(perUser, theirs.Count);
            Assert.All(
                theirs,
                subitem =>
                {
                    var item = Assert.Single(items, i => i.Id == subitem.BusinessItemId);
                    Assert.Equal(demoUser.PersonalTeamId, item.TeamId);
                    Assert.Equal(demoUser.UserId, subitem.CreatedBy);
                    Assert.Equal(DemoDataSet.ItemDevice, subitem.CreatedDevice);
                }
            );
            // So that the demo shows a draft's subitem, at the draft's address.
            Assert.Contains(
                theirs,
                subitem => items.Single(i => i.Id == subitem.BusinessItemId).IsDraft
            );
            // So that the demo shows a subitem draft, among its business item's drafts, and
            // that a draft may share a finished subitem's month.
            Assert.Contains(
                theirs,
                subitem =>
                    subitem.IsDraft
                    && theirs.Any(other =>
                        !other.IsDraft
                        && other.BusinessItemId == subitem.BusinessItemId
                        && other.Month == subitem.Month
                    )
            );
            // So that the demo shows a subitem restored from the trash as it was, and another
            // whose month a finished subitem of its business item has now, which is restored
            // as a draft instead.
            var trashed = theirs.Where(s => s.IsInTrash).ToList();
            Assert.Equal(DemoDataSet.TrashedSubitems.Count, trashed.Count);
            bool MonthIsTaken(Subitem subitem) =>
                theirs.Any(other =>
                    !other.IsDraft
                    && !other.IsInTrash
                    && other.BusinessItemId == subitem.BusinessItemId
                    && other.Month == subitem.Month
                );
            Assert.Contains(trashed, subitem => !MonthIsTaken(subitem));
            Assert.Contains(trashed, MonthIsTaken);
            // So that the demo shows a trashed business item's subitems, read-only, as they
            // were when it was deleted, and that restoring it brings them back, those in its
            // subitem trash included.
            var hazelCrate = Assert.Single(
                items,
                i => i.TeamId == demoUser.PersonalTeamId && i.CanonicalId == "hazel-crate"
            );
            Assert.True(hazelCrate.IsInTrash);
            var hazelCrates = theirs.Where(s => s.BusinessItemId == hazelCrate.Id).ToList();
            Assert.Contains(hazelCrates, s => !s.IsDraft && !s.IsInTrash);
            Assert.Contains(hazelCrates, s => s.IsInTrash);
            Assert.All(hazelCrates, s => Assert.True(s.UpdatedAt < hazelCrate.DeletedAt));
            // So that the demo shows that only a subitem of the same business item can't
            // share a canonical ID or a month.
            Assert.Contains(
                theirs,
                subitem =>
                    theirs.Any(other =>
                        other.BusinessItemId != subitem.BusinessItemId
                        && other.CanonicalId == subitem.CanonicalId
                        && other.Month == subitem.Month
                    )
            );
        }
    }

    [Fact]
    public async Task SeedingAgain_WritesNothing()
    {
        await _database.SeedAsync();
        var before = await RowVersionsAsync();
        // An empty table would show nothing, so each of the product's needs demo data.
        Assert.All(
            SeededTables(),
            table => Assert.Contains(before, row => (row.Database, row.Table) == table)
        );

        await _database.SeedAsync();

        Assert.Equal(before, await RowVersionsAsync());
    }

    [Fact]
    public async Task SeedingAfterANewerVersion_AcceptsItBesideTheEarlierOne()
    {
        await _database.SeedAsync();
        var join = SeederDatabaseFixture.CurrentJoinRequirements;

        await _database.SeedAsync(
            new JoinRequirements
            {
                MinimumAge = join.MinimumAge,
                TermsVersion = "a-newer-version",
                PrivacyPolicyVersion = join.PrivacyPolicyVersion,
            }
        );

        await using var product = _database.NewProductContext();
        var terms = await product
            .LegalAcceptances.Where(a =>
                a.UserId == DemoDataSet.Users[0].UserId && a.Document == LegalDocument.Terms
            )
            .Select(a => a.Version)
            .ToListAsync(CancellationToken);
        Assert.Equal(["a-newer-version", join.TermsVersion], terms.Order().Reverse());
    }

    // A demo user may change their email, and seeding again restores the demo.
    [Fact]
    public async Task SeedingAgain_AfterADemoUsersEmailChanged_PutsItBack()
    {
        await _database.SeedAsync();
        var demoUser = DemoDataSet.Users[0];
        var normalizer = new UpperInvariantLookupNormalizer();
        await using (var identity = _database.NewIdentityContext())
        {
            var changed = await identity.Users.SingleAsync(
                i => i.Id == demoUser.IdentityId,
                CancellationToken
            );
            changed.Email = changed.UserName = "changed@example.test";
            changed.NormalizedEmail = changed.NormalizedUserName = normalizer.NormalizeEmail(
                "changed@example.test"
            );
            await identity.SaveChangesAsync(CancellationToken);
        }

        await _database.SeedAsync();

        await using var reseeded = _database.NewIdentityContext();
        var restored = await reseeded.Users.SingleAsync(
            i => i.Id == demoUser.IdentityId,
            CancellationToken
        );
        Assert.Equal(demoUser.Email, restored.Email);
        Assert.Equal(demoUser.Email, restored.UserName);
        Assert.Equal(normalizer.NormalizeEmail(demoUser.Email), restored.NormalizedEmail);
        Assert.Equal(normalizer.NormalizeName(demoUser.Email), restored.NormalizedUserName);
    }

    [Fact]
    public async Task Seeding_WhenSomeoneElseHasADemoUsersEmail_FailsNamingTheFix()
    {
        var demoUser = DemoDataSet.Users[0];
        await using (var identity = _database.NewIdentityContext())
        {
            var normalizer = new UpperInvariantLookupNormalizer();
            identity.Users.Add(
                new IdentityUser<Guid>
                {
                    Id = Guid.CreateVersion7(),
                    UserName = demoUser.Email,
                    NormalizedUserName = normalizer.NormalizeName(demoUser.Email),
                    Email = demoUser.Email,
                    NormalizedEmail = normalizer.NormalizeEmail(demoUser.Email),
                    EmailConfirmed = true,
                }
            );
            await identity.SaveChangesAsync(CancellationToken);
        }

        var failure = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            _database.SeedAsync()
        );

        Assert.Contains(demoUser.Email, failure.Message, StringComparison.Ordinal);
        Assert.Contains("mise drop-db", failure.Message, StringComparison.Ordinal);
        await using var product = _database.NewProductContext();
        Assert.False(await product.Users.AnyAsync(CancellationToken));
    }

    // Every table of the product's but its data protection keys', which each host writes for
    // itself. Of the identity host's, only the identities, since signing in writes the rest.
    private List<(string Database, string Table)> SeededTables()
    {
        using var product = _database.NewProductContext();
        return
        [
            .. TablesOf(product)
                .Where(table => table.Name != "data_protection_keys")
                .Select(table => ("product", table.Name)),
            ("identity", "identities"),
        ];
    }

    // Every row of every table in both databases, with its `xmin`, the transaction that last
    // wrote it, which changes with any write to the row, even one that changes no value.
    private async Task<List<RowVersion>> RowVersionsAsync()
    {
        await using var product = _database.NewProductContext();
        await using var identity = _database.NewIdentityContext();
        return
        [
            .. await RowVersionsAsync("product", product),
            .. await RowVersionsAsync("identity", identity),
        ];
    }

    // Reads the tables from the model, so that a new entity's is covered without asking.
    // The relational model lists each table once, however many entities are mapped to it,
    // and lists views apart, which have no `xmin`.
    private static async Task<List<RowVersion>> RowVersionsAsync(string database, DbContext context)
    {
        var sqlNames = context.GetService<ISqlGenerationHelper>();
        var rows = new List<RowVersion>();
        foreach (var table in TablesOf(context))
        {
            var key = string.Join(
                ", ",
                table.PrimaryKey?.Columns.Select(column => sqlNames.DelimitIdentifier(column.Name))
                    ?? []
            );
            var sql =
                $"""SELECT ROW({key})::text || ' ' || xmin AS "Value" FROM {sqlNames.DelimitIdentifier(table.Name, table.Schema)}""";
            var versions = await context
                .Database.SqlQueryRaw<string>(sql)
                .ToListAsync(CancellationToken);
            rows.AddRange(
                versions
                    .Order(StringComparer.Ordinal)
                    .Select(version => new RowVersion(database, table.Name, version))
            );
        }

        return rows;
    }

    private static IEnumerable<ITable> TablesOf(DbContext context) =>
        context.Model.GetRelationalModel().Tables;

    private sealed record RowVersion(string Database, string Table, string KeyAndVersion);
}
