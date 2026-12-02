using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Adding a BusinessItem, and finding it again, against a real database: what's stored,
/// each mistake answered by its field, drafts, which may leave fields out, uniqueness
/// within a team, which the database enforces under concurrent saves, and each team's
/// items kept from every other team.
/// </summary>
public sealed class BusinessItemsTests : IAsyncLifetime
{
    // As `appsettings.json` names them.
    private const string TermsVersion = "2026-11-17";
    private const string PrivacyPolicyVersion = "2026-11-17";

    private const string SafariOnAMac =
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";

    private readonly ApiDatabaseFixture _database = new();

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task Create_StoresTheItem_WhoWroteItWhenAndOnWhatDevice_AndAnswersIt()
    {
        using var client = await JoinedClientAsync();
        client.DefaultRequestHeaders.UserAgent.ParseAdd(SafariOnAMac);

        using var response = await CreateAsync(client, Widget());

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        var id = created.GetProperty("id").GetGuid();
        Assert.Equal($"/business-items/{id}", response.Headers.Location?.OriginalString);
        Assert.Equal("widget-1", created.GetProperty("canonicalId").GetString());
        Assert.Equal("12.5", created.GetProperty("measure").GetString());
        Assert.Equal(3, created.GetProperty("rank").GetInt32());
        Assert.Equal("B", created.GetProperty("tier").GetString());
        Assert.Equal("Mac · Safari", created.GetProperty("createdDevice").GetString());

        await using var context = _database.NewContext();
        var stored = await context
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(CancellationToken);
        var user = await context.Users.SingleAsync(CancellationToken);
        var membership = await context
            .Memberships.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(CancellationToken);
        Assert.Equal(id, stored.Id);
        Assert.Equal(membership.TeamId, stored.TeamId);
        Assert.Equal("Widget", stored.Name);
        Assert.Equal(new DateTimeOffset(2026, 11, 17, 15, 30, 0, TimeSpan.Zero), stored.StartsAt);
        Assert.Equal(12.5m, stored.Measure);
        Assert.Equal(BusinessItemTier.B, stored.Tier);
        Assert.Equal("Fragile.", stored.Notes);
        Assert.Equal(user.Id, stored.CreatedBy);
        Assert.Equal(TestTokens.Now, stored.CreatedAt);
        Assert.Equal("Mac · Safari", stored.CreatedDevice);
        Assert.Equal(user.Id, stored.UpdatedBy);
        Assert.Equal(TestTokens.Now, stored.UpdatedAt);
        Assert.Equal("Mac · Safari", stored.UpdatedDevice);
    }

    [Fact]
    public async Task Get_AtItsLocation_AnswersWhatCreatingAnswered()
    {
        using var client = await JoinedClientAsync();
        using var created = await CreateAsync(client, Widget());

        using var response = await client.GetAsync(created.Headers.Location, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(
            await created.Content.ReadAsStringAsync(CancellationToken),
            await response.Content.ReadAsStringAsync(CancellationToken)
        );
    }

    [Fact]
    public async Task List_ByCanonicalId_FindsTheItem_IgnoringCase()
    {
        using var client = await JoinedClientAsync();
        using var created = await CreateAsync(client, Widget());
        var id = (await created.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("id")
            .GetGuid();

        var found = await ListAsync(client, "WIDGET-1");
        var none = await ListAsync(client, "widget-2");

        Assert.Equal([id], found);
        Assert.Empty(none);
    }

    // As when the client's own check is bypassed.
    [Fact]
    public async Task Create_WithAMistakeInEachField_GetsAValidationProblem_WithEachFieldsErrorAndCode()
    {
        using var client = await JoinedClientAsync();

        using var response = await CreateAsync(
            client,
            new
            {
                canonicalId = "-widget",
                name = "",
                start = "2026-11-17T09:30:00Z",
                end = "2026-11-17T09:29:00Z",
                measure = "twelve",
                rank = 2.5,
                tier = "D",
                notes = (string?)null,
            }
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var problem = await ReadProblemAsync(response);
        var root = problem.RootElement;
        Assert.Equal("badRequest", root.GetProperty("code").GetString());
        Assert.Equal(
            ["canonicalId", "end", "measure", "name", "rank", "tier"],
            root.GetProperty("errors").EnumerateObject().Select(f => f.Name).Order()
        );
        Assert.Equal(
            [
                ("canonicalId", "invalid"),
                ("end", "beforeStart"),
                ("measure", "invalid"),
                ("name", "required"),
                ("rank", "invalid"),
                ("tier", "invalid"),
            ],
            root.GetProperty("errorCodes")
                .EnumerateObject()
                .Select(f => (f.Name, Assert.Single(f.Value.EnumerateArray()).GetString()!))
                .OrderBy(f => f.Name)
        );
        await using var context = _database.NewContext();
        Assert.False(
            await context
                .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
                .AnyAsync(CancellationToken)
        );
    }

    [Fact]
    public async Task Create_WithACanonicalIdAndARankThatAreTaken_IsAnErrorOfEach_AndShiftsNothing()
    {
        using var client = await JoinedClientAsync();
        (await CreateAsync(client, Widget())).EnsureSuccessStatusCode();

        using var response = await CreateAsync(
            client,
            Widget(canonicalId: "WIDGET-1", rank: 3, name: "Another widget")
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var problem = await ReadProblemAsync(response);
        Assert.Equal(
            [("canonicalId", "taken"), ("rank", "taken")],
            problem
                .RootElement.GetProperty("errorCodes")
                .EnumerateObject()
                .Select(f => (f.Name, Assert.Single(f.Value.EnumerateArray()).GetString()!))
                .OrderBy(f => f.Name)
        );
        await using var context = _database.NewContext();
        var stored = await context
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(CancellationToken);
        Assert.Equal(("widget-1", 3, "Widget"), (stored.CanonicalId, stored.Rank, stored.Name));
    }

    [Fact]
    public async Task Create_ADraftWithOnlyACanonicalId_StoresIt_AndAnswersWhatItLeftOutAsNull()
    {
        using var client = await JoinedClientAsync();

        using var response = await CreateAsync(
            client,
            new { canonicalId = "widget-1", draft = true }
        );

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.True(created.GetProperty("draft").GetBoolean());
        foreach (var field in new[] { "name", "start", "end", "measure", "rank", "tier", "notes" })
        {
            Assert.Equal(JsonValueKind.Null, created.GetProperty(field).ValueKind);
        }

        await using var context = _database.NewContext();
        var stored = await context
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(CancellationToken);
        Assert.True(stored.IsDraft);
        Assert.Equal((null, null), (stored.Name, stored.Rank));
    }

    [Fact]
    public async Task Create_WithoutTheDraftFlag_RequiresEveryFieldButNotes()
    {
        using var client = await JoinedClientAsync();

        using var response = await CreateAsync(client, new { canonicalId = "widget-1" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var problem = await ReadProblemAsync(response);
        Assert.Equal(
            ["end", "measure", "name", "rank", "start", "tier"],
            problem
                .RootElement.GetProperty("errorCodes")
                .EnumerateObject()
                .Where(f => Assert.Single(f.Value.EnumerateArray()).GetString() == "required")
                .Select(f => f.Name)
                .Order()
        );
    }

    [Fact]
    public async Task Create_DraftsWithoutARank_DontCollide()
    {
        using var client = await JoinedClientAsync();

        using var first = await CreateAsync(client, new { canonicalId = "widget-1", draft = true });
        using var second = await CreateAsync(
            client,
            new { canonicalId = "widget-2", draft = true }
        );

        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.Created, second.StatusCode);
    }

    [Fact]
    public async Task Create_ADraftWithACanonicalIdAndARankThatAreTaken_IsAnErrorOfEach()
    {
        using var client = await JoinedClientAsync();
        (await CreateAsync(client, Widget())).EnsureSuccessStatusCode();

        using var response = await CreateAsync(
            client,
            new
            {
                canonicalId = "Widget-1",
                rank = 3,
                draft = true,
            }
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var problem = await ReadProblemAsync(response);
        Assert.Equal(
            [("canonicalId", "taken"), ("rank", "taken")],
            problem
                .RootElement.GetProperty("errorCodes")
                .EnumerateObject()
                .Select(f => (f.Name, Assert.Single(f.Value.EnumerateArray()).GetString()!))
                .OrderBy(f => f.Name)
        );
    }

    // So that nothing but a draft can be stored without a required field, even by a write
    // that skips `BusinessItemContent`.
    [Fact]
    public async Task TheDatabase_RefusesAnItemThatIsntADraft_WithoutARequiredField()
    {
        using var client = await JoinedClientAsync();
        using var created = await CreateAsync(
            client,
            new { canonicalId = "widget-1", draft = true }
        );
        created.EnsureSuccessStatusCode();
        await using var context = _database.NewContext();
        var stored = await context
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(CancellationToken);

        stored.IsDraft = false;
        var refused = await Assert.ThrowsAsync<DbUpdateException>(() =>
            context.SaveChangesAsync(CancellationToken)
        );

        Assert.Contains(
            "ck_business_items_complete",
            refused.InnerException?.Message,
            StringComparison.Ordinal
        );
    }

    // The database's unique indexes decide, so no two saves at once both take one.
    [Theory]
    [InlineData("rank")]
    [InlineData("canonicalId")]
    public async Task Create_ConcurrentSavesOfOneValue_SaveOnlyOne_AndRefuseTheRestByTheField(
        string field
    )
    {
        const int saves = 8;
        using var client = await JoinedClientAsync();

        var responses = await Task.WhenAll(
            Enumerable
                .Range(1, saves)
                .Select(n =>
                    CreateAsync(
                        client,
                        field == "rank"
                            ? Widget(canonicalId: $"widget-{n}", rank: 7)
                            : Widget(canonicalId: "widget", rank: n)
                    )
                )
        );

        try
        {
            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Created);
            foreach (var refused in responses.Where(r => r.StatusCode != HttpStatusCode.Created))
            {
                Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
                using var problem = await ReadProblemAsync(refused);
                Assert.Equal(
                    ["taken"],
                    problem
                        .RootElement.GetProperty("errorCodes")
                        .GetProperty(field)
                        .EnumerateArray()
                        .Select(code => code.GetString())
                );
            }
        }
        finally
        {
            foreach (var response in responses)
            {
                response.Dispose();
            }
        }
    }

    [Fact]
    public async Task Create_TheSameCanonicalIdAndRank_InAnotherTeam_IsFine()
    {
        using var ada = await JoinedClientAsync("ada");
        using var grace = await JoinedClientAsync("grace");

        using var adas = await CreateAsync(ada, Widget());
        using var graces = await CreateAsync(grace, Widget());

        Assert.Equal(HttpStatusCode.Created, adas.StatusCode);
        Assert.Equal(HttpStatusCode.Created, graces.StatusCode);
    }

    // Not `403`, which would say that it exists.
    [Fact]
    public async Task AnotherTeamsItem_IsNotFound_ByItsIdOrItsCanonicalId()
    {
        using var ada = await JoinedClientAsync("ada");
        using var grace = await JoinedClientAsync("grace");
        using var created = await CreateAsync(ada, Widget());

        using var response = await grace.GetAsync(created.Headers.Location, CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        using var problem = await ReadProblemAsync(response);
        Assert.Equal("notFound", problem.RootElement.GetProperty("code").GetString());
        Assert.Empty(await ListAsync(grace, "widget-1"));
    }

    [Fact]
    public async Task Create_BeforeJoining_GetsAJoinRequiredProblem()
    {
        using var client = _database.CreateSignedInClient();

        using var response = await CreateAsync(client, Widget());

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        using var problem = await ReadProblemAsync(response);
        Assert.Equal("joinRequired", problem.RootElement.GetProperty("code").GetString());
    }

    private async Task<HttpClient> JoinedClientAsync(string subject = TestTokens.Subject)
    {
        var client = _database.CreateSignedInClient(subject);
        using var joined = await client.PostAsJsonAsync(
            "/internal/join",
            new
            {
                displayName = subject,
                attestsMinimumAge = true,
                termsVersion = TermsVersion,
                privacyPolicyVersion = PrivacyPolicyVersion,
            },
            CancellationToken
        );
        joined.EnsureSuccessStatusCode();
        return client;
    }

    private static object Widget(
        string canonicalId = "widget-1",
        int rank = 3,
        string name = "Widget"
    ) =>
        new
        {
            canonicalId,
            name,
            // In another offset, which is stored in UTC.
            start = "2026-11-17T09:30:00-06:00",
            end = "2026-11-17T11:30:00-06:00",
            measure = "12.50",
            rank,
            tier = "B",
            notes = "Fragile.",
        };

    private static Task<HttpResponseMessage> CreateAsync(HttpClient client, object item) =>
        client.PostAsJsonAsync("/business-items", item, CancellationToken);

    private static async Task<List<Guid>> ListAsync(HttpClient client, string canonicalId)
    {
        using var response = await client.GetAsync(
            $"/business-items?canonicalId={Uri.EscapeDataString(canonicalId)}",
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        return
        [
            .. page.GetProperty("items")
                .EnumerateArray()
                .Select(i => i.GetProperty("id").GetGuid()),
        ];
    }

    private static async Task<JsonDocument> ReadProblemAsync(HttpResponseMessage response)
    {
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        return await JsonDocument.ParseAsync(
            await response.Content.ReadAsStreamAsync(CancellationToken),
            cancellationToken: CancellationToken
        );
    }
}
