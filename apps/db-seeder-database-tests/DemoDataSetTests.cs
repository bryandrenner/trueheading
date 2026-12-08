using System.Text;
using B2cStarter.Database;
using B2cStarter.DbSeeder.DataSets;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.DbSeeder.Database.Tests;

/// <summary>
/// The demo data set, applied as the DB seeder applies it, once and again. The
/// end-to-end tests sign in as a demo user, which shows that the identity host and the
/// API accept what it seeds.
/// </summary>
public sealed class DemoDataSetTests : IAsyncLifetime
{
    private readonly SeederDatabaseFixture _database = new();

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
            // So that the demo shows loading more than the list's first page, of 25.
            Assert.True(theirs.Count > 25);
            // So that adding an item with a trashed one's rank shows that the trash keeps it.
            Assert.Contains(trashed, item => item.Rank is not null);
            Assert.DoesNotContain(
                theirs,
                item => trashed.Any(t => t.Rank is not null && t.Rank == item.Rank)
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
    public async Task SeedingAgain_WritesNothing()
    {
        await _database.SeedAsync();
        var before = await RowVersionsAsync();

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

    [Fact]
    public void DemoUsers_HaveDistinctNumbersAndEmails_AndNormalizedNames()
    {
        Assert.Equal(
            DemoDataSet.Users.Count,
            DemoDataSet.Users.Select(u => u.Number).Distinct().Count()
        );
        Assert.Equal(
            DemoDataSet.Users.Count,
            DemoDataSet
                .Users.Select(u => u.Email)
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Count()
        );
        Assert.All(
            DemoDataSet.Users,
            u =>
                Assert.Equal(u.DisplayName.Trim().Normalize(NormalizationForm.FormC), u.DisplayName)
        );
    }

    // Each seeded row's `xmin`, the transaction that last wrote it, which changes with
    // any write to the row, even one that changes no value.
    private async Task<List<string>> RowVersionsAsync()
    {
        await using var product = _database.NewProductContext();
        var rows = await product
            .Database.SqlQuery<string>(
                $"""
                SELECT 'users ' || id || ' ' || xmin AS "Value" FROM users
                UNION ALL SELECT 'teams ' || id || ' ' || xmin FROM teams
                UNION ALL SELECT 'memberships ' || id || ' ' || xmin FROM memberships
                UNION ALL SELECT 'legal_acceptances ' || id || ' ' || xmin FROM legal_acceptances
                UNION ALL SELECT 'business_items ' || id || ' ' || xmin FROM business_items
                """
            )
            .ToListAsync(CancellationToken);
        await using var identity = _database.NewIdentityContext();
        rows.AddRange(
            await identity
                .Database.SqlQuery<string>(
                    $"""SELECT 'identities ' || id || ' ' || xmin AS "Value" FROM identities"""
                )
                .ToListAsync(CancellationToken)
        );
        rows.Sort(StringComparer.Ordinal);
        return rows;
    }
}
