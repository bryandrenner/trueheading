using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Joining;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Joining, against a real database: what it stores, that it stores it once, and that
/// the product's operations wait for it, and for each newer version of the terms and the
/// privacy policy.
/// </summary>
public sealed class JoiningTests : IAsyncLifetime
{
    private readonly ApiDatabaseFixture _database = new();

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task Status_BeforeJoining_SaysWhatJoiningAsks()
    {
        using var client = _database.CreateSignedInClient();

        var status = await GetJsonAsync(client, "/internal/join");

        Assert.False(status.GetProperty("joined").GetBoolean());
        Assert.Equal(18, status.GetProperty("minimumAge").GetInt32());
        var terms = status.GetProperty("terms");
        Assert.Equal(_database.Join.TermsVersion, terms.GetProperty("version").GetString());
        Assert.Equal(ApiFactory.TermsUrl, terms.GetProperty("url").GetString());
        Assert.False(terms.GetProperty("accepted").GetBoolean());
        var privacyPolicy = status.GetProperty("privacyPolicy");
        Assert.Equal(
            _database.Join.PrivacyPolicyVersion,
            privacyPolicy.GetProperty("version").GetString()
        );
        Assert.Equal(ApiFactory.PrivacyPolicyUrl, privacyPolicy.GetProperty("url").GetString());
        Assert.False(privacyPolicy.GetProperty("accepted").GetBoolean());
        Assert.Equal(ApiFactory.HomepageUrl, status.GetProperty("homepageUrl").GetString());
    }

    [Fact]
    public async Task ProductOperation_BeforeJoining_GetsAJoinRequiredProblem()
    {
        using var client = _database.CreateSignedInClient();

        using var response = await client.GetAsync("/internal/me", CancellationToken);

        await AssertJoinRequiredAsync(response);
    }

    [Fact]
    public async Task Join_CreatesTheUser_TheirPersonalTeam_AndTheirOwnerMembership_InOneGo()
    {
        using var client = _database.CreateSignedInClient();

        using var response = await JoinAsync(client, "  Ada Lovelace ");

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal("/internal/me", response.Headers.Location?.OriginalString);
        var joined = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal("Ada Lovelace", joined.GetProperty("displayName").GetString());

        await using var context = _database.NewContext();
        var user = await context.Users.SingleAsync(CancellationToken);
        Assert.Equal(TestTokens.Subject, user.Subject);
        Assert.Equal("Ada Lovelace", user.DisplayName);
        Assert.Equal(TestTokens.Now, user.JoinedAt);
        var membership = await context
            .Memberships.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(CancellationToken);
        Assert.Equal(user.Id, membership.UserId);
        Assert.Equal(TeamRole.Owner, membership.Role);
        Assert.Equal(
            (
                await context
                    .Teams.IgnoreQueryFilters([Tenancy.TeamFilter])
                    .SingleAsync(CancellationToken)
            ).Id,
            membership.TeamId
        );
        Assert.Equal(membership.TeamId, joined.GetProperty("team").GetProperty("id").GetGuid());
        Assert.Equal("owner", joined.GetProperty("team").GetProperty("role").GetString());
    }

    [Fact]
    public async Task Join_IsLoggedOnce_ByTheUsersId()
    {
        using var client = _database.CreateSignedInClient();
        (await JoinAsync(client, "Ada")).EnsureSuccessStatusCode();
        (await JoinAsync(client, "Ada")).EnsureSuccessStatusCode();

        await using var context = _database.NewContext();
        var user = await context.Users.SingleAsync(CancellationToken);
        var logged = Assert.Single(
            _database.Logs.GetSnapshot(),
            record => record.Category == typeof(JoinEndpoints).FullName
        );
        Assert.Equal(LogLevel.Information, logged.Level);
        Assert.Contains($"{user.Id}", logged.Message, StringComparison.Ordinal);
        Assert.DoesNotContain("Ada", logged.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Join_RecordsTheAgeAttestation_AndTheAcceptances_WithTheirVersionsAndWhen()
    {
        using var client = _database.CreateSignedInClient();

        using var response = await JoinAsync(client);

        response.EnsureSuccessStatusCode();
        await using var context = _database.NewContext();
        var user = await context.Users.SingleAsync(CancellationToken);
        Assert.Equal(18, user.AttestedMinimumAge);
        Assert.Equal(TestTokens.Now, user.AgeAttestedAt);
        // By what's stored, so `privacy_policy` before `terms`.
        var acceptances = await context
            .LegalAcceptances.OrderBy(a => a.Document)
            .Select(a => new
            {
                a.UserId,
                a.Document,
                a.Version,
                a.AcceptedAt,
            })
            .ToListAsync(CancellationToken);
        Assert.Equal(
            [
                new
                {
                    UserId = user.Id,
                    Document = LegalDocument.PrivacyPolicy,
                    Version = _database.Join.PrivacyPolicyVersion,
                    AcceptedAt = TestTokens.Now,
                },
                new
                {
                    UserId = user.Id,
                    Document = LegalDocument.Terms,
                    Version = _database.Join.TermsVersion,
                    AcceptedAt = TestTokens.Now,
                },
            ],
            acceptances
        );
    }

    [Fact]
    public async Task Join_Again_CreatesNothingMore()
    {
        using var client = _database.CreateSignedInClient();
        (await JoinAsync(client, "Ada")).EnsureSuccessStatusCode();

        using var again = await JoinAsync(client, "Someone else");

        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        var joined = await again.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal("Ada", joined.GetProperty("displayName").GetString());
        Assert.Equal("owner", joined.GetProperty("team").GetProperty("role").GetString());
        await AssertStoredAsync(users: 1, teams: 1, memberships: 1, acceptances: 2);
    }

    [Fact]
    public async Task Join_TwiceAtOnce_CreatesOneUser()
    {
        using var client = _database.CreateSignedInClient();

        var responses = await Task.WhenAll(JoinAsync(client), JoinAsync(client));

        Assert.All(responses, response => Assert.True(response.IsSuccessStatusCode));
        await AssertStoredAsync(users: 1, teams: 1, memberships: 1, acceptances: 2);
        foreach (var response in responses)
        {
            response.Dispose();
        }
    }

    [Fact]
    public async Task Join_WithoutTheAgeAttestation_StoresNothing()
    {
        using var client = _database.CreateSignedInClient();

        using var response = await JoinAsync(client, attestsMinimumAge: false);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        await AssertStoredAsync(users: 0, teams: 0, memberships: 0, acceptances: 0);
        using var me = await client.GetAsync("/internal/me", CancellationToken);
        await AssertJoinRequiredAsync(me);
    }

    [Fact]
    public async Task Me_AfterJoining_SaysWhoIsCalling_ByTheirDisplayName_InTheirPersonalTeam()
    {
        using var client = _database.CreateSignedInClient();
        (await JoinAsync(client, "Ada")).EnsureSuccessStatusCode();

        var me = await GetJsonAsync(client, "/internal/me");

        Assert.Equal(TestTokens.Subject, me.GetProperty("subject").GetString());
        Assert.Equal(TestTokens.Email, me.GetProperty("email").GetString());
        Assert.Equal("Ada", me.GetProperty("displayName").GetString());
        await using var context = _database.NewContext();
        var team = await context
            .Teams.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(CancellationToken);
        Assert.Equal(team.Id, me.GetProperty("team").GetProperty("id").GetGuid());
        Assert.Equal("owner", me.GetProperty("team").GetProperty("role").GetString());
    }

    // The role comes from the membership on each request, so that changing it takes effect
    // at once.
    [Fact]
    public async Task Me_ForAMemberWhoseRoleChanged_SaysTheirNewRole()
    {
        using var client = _database.CreateSignedInClient();
        (await JoinAsync(client)).EnsureSuccessStatusCode();
        await using (var context = _database.NewContext())
        {
            await context
                .Memberships.IgnoreQueryFilters([Tenancy.TeamFilter])
                .Where(m => m.User!.Subject == TestTokens.Subject)
                .ExecuteUpdateAsync(
                    set => set.SetProperty(m => m.Role, TeamRole.Viewer),
                    CancellationToken
                );
        }

        var me = await GetJsonAsync(client, "/internal/me");

        Assert.Equal("viewer", me.GetProperty("team").GetProperty("role").GetString());
    }

    [Fact]
    public async Task Me_ForTwoUsers_ResolvesEachOnesOwnTeam()
    {
        using var ada = _database.CreateSignedInClient();
        using var grace = _database.CreateSignedInClient(subject: "grace");
        (await JoinAsync(ada, "Ada")).EnsureSuccessStatusCode();
        (await JoinAsync(grace, "Grace")).EnsureSuccessStatusCode();

        var adasTeam = (await GetJsonAsync(ada, "/internal/me")).GetProperty("team");
        var gracesTeam = (await GetJsonAsync(grace, "/internal/me")).GetProperty("team");

        await using var context = _database.NewContext();
        var memberships = await context
            .Memberships.IgnoreQueryFilters([Tenancy.TeamFilter])
            .Include(m => m.User)
            .ToDictionaryAsync(m => m.User!.Subject, m => m.TeamId, CancellationToken);
        Assert.Equal(memberships[TestTokens.Subject], adasTeam.GetProperty("id").GetGuid());
        Assert.Equal(memberships["grace"], gracesTeam.GetProperty("id").GetGuid());
        Assert.NotEqual(memberships[TestTokens.Subject], memberships["grace"]);
    }

    [Fact]
    public async Task Status_AfterJoining_SaysJoined_WithBothAccepted()
    {
        using var client = _database.CreateSignedInClient();
        (await JoinAsync(client)).EnsureSuccessStatusCode();

        var status = await GetJsonAsync(client, "/internal/join");

        Assert.True(status.GetProperty("joined").GetBoolean());
        Assert.True(status.GetProperty("terms").GetProperty("accepted").GetBoolean());
        Assert.True(status.GetProperty("privacyPolicy").GetProperty("accepted").GetBoolean());
    }

    [Fact]
    public async Task OneUsersJoining_LeavesAnotherIdentityUnjoined()
    {
        using var client = _database.CreateSignedInClient();
        (await JoinAsync(client)).EnsureSuccessStatusCode();
        using var other = _database.CreateSignedInClient(
            subject: "0198f1a2-0000-7000-8000-000000000002"
        );

        using var response = await other.GetAsync("/internal/me", CancellationToken);

        await AssertJoinRequiredAsync(response);
    }

    [Fact]
    public async Task NewerTermsVersion_AsksForItsAcceptanceAlone_ThenLetsTheUserContinue()
    {
        using (var client = _database.CreateSignedInClient())
        {
            (await JoinAsync(client)).EnsureSuccessStatusCode();
        }

        using var newerTerms = _database.WithSettings(("Join:TermsVersion", "2027-01-01"));
        using var updated = _database.CreateSignedInClient(api: newerTerms);

        var status = await GetJsonAsync(updated, "/internal/join");
        Assert.True(status.GetProperty("joined").GetBoolean());
        Assert.False(status.GetProperty("terms").GetProperty("accepted").GetBoolean());
        Assert.True(status.GetProperty("privacyPolicy").GetProperty("accepted").GetBoolean());
        using (var me = await updated.GetAsync("/internal/me", CancellationToken))
        {
            await AssertJoinRequiredAsync(me);
        }

        using var accepted = await updated.PostAsJsonAsync(
            "/internal/legal-acceptances",
            new { termsVersion = "2027-01-01" },
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.NoContent, accepted.StatusCode);
        using var meAfter = await updated.GetAsync("/internal/me", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, meAfter.StatusCode);
        await using var context = _database.NewContext();
        Assert.Equal(
            [_database.Join.TermsVersion, "2027-01-01"],
            await context
                .LegalAcceptances.Where(a => a.Document == LegalDocument.Terms)
                .OrderBy(a => a.Version)
                .Select(a => a.Version)
                .ToListAsync(CancellationToken)
        );
    }

    [Fact]
    public async Task AcceptLegalDocuments_Again_RecordsNothingMore()
    {
        using var client = _database.CreateSignedInClient();
        (await JoinAsync(client)).EnsureSuccessStatusCode();

        using var response = await client.PostAsJsonAsync(
            "/internal/legal-acceptances",
            new
            {
                termsVersion = _database.Join.TermsVersion,
                privacyPolicyVersion = _database.Join.PrivacyPolicyVersion,
            },
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        await AssertStoredAsync(users: 1, teams: 1, memberships: 1, acceptances: 2);
    }

    [Fact]
    public async Task AcceptLegalDocuments_BeforeJoining_GetsAJoinRequiredProblem_StoringNothing()
    {
        using var client = _database.CreateSignedInClient();

        using var response = await client.PostAsJsonAsync(
            "/internal/legal-acceptances",
            new { termsVersion = _database.Join.TermsVersion },
            CancellationToken
        );

        await AssertJoinRequiredAsync(response);
        await AssertStoredAsync(users: 0, teams: 0, memberships: 0, acceptances: 0);
    }

    private Task<HttpResponseMessage> JoinAsync(
        HttpClient client,
        string displayName = "Ada",
        bool attestsMinimumAge = true
    ) =>
        client.PostAsJsonAsync(
            "/internal/join",
            new
            {
                displayName,
                attestsMinimumAge,
                termsVersion = _database.Join.TermsVersion,
                privacyPolicyVersion = _database.Join.PrivacyPolicyVersion,
            },
            CancellationToken
        );

    private static async Task<JsonElement> GetJsonAsync(HttpClient client, string path)
    {
        using var response = await client.GetAsync(path, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
    }

    private static async Task AssertJoinRequiredAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal("joinRequired", problem.GetProperty("code").GetString());
    }

    private async Task AssertStoredAsync(int users, int teams, int memberships, int acceptances)
    {
        await using var context = _database.NewContext();
        Assert.Equal(
            (users, teams, memberships, acceptances),
            (
                await context.Users.CountAsync(CancellationToken),
                await context
                    .Teams.IgnoreQueryFilters([Tenancy.TeamFilter])
                    .CountAsync(CancellationToken),
                await context
                    .Memberships.IgnoreQueryFilters([Tenancy.TeamFilter])
                    .CountAsync(CancellationToken),
                await context.LegalAcceptances.CountAsync(CancellationToken)
            )
        );
    }
}
