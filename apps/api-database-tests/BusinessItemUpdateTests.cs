using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using B2cStarter.HostTesting;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Editing a BusinessItem, against a real database: what's stored, each mistake answered
/// by its field, and its version, which each response carries, and each update names, so
/// that none overwrites a newer one unknowingly, even when several are saved at once.
/// </summary>
public sealed class BusinessItemUpdateTests(ApiDatabaseServer server) : IAsyncLifetime
{
    private const string FirefoxOnWindows =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0";

    private readonly ApiDatabaseFixture _database = new(server);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task EachResponse_CarriesTheItemsVersion_AsItsETag()
    {
        using var client = await _database.CreateJoinedClientAsync();

        using var created = await CreateAsync(client);
        using var got = await client.GetAsync(created.Headers.Location, CancellationToken);
        using var updated = await UpdateAsync(client, created.Headers.Location!, "\"1\"", Edited());
        using var gotAgain = await client.GetAsync(created.Headers.Location, CancellationToken);

        Assert.Equal("\"1\"", created.Headers.ETag?.ToString());
        Assert.Equal(1, await VersionAsync(created));
        Assert.Equal("\"1\"", got.Headers.ETag?.ToString());
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        Assert.Equal("\"2\"", updated.Headers.ETag?.ToString());
        Assert.Equal(2, await VersionAsync(updated));
        Assert.Equal("\"2\"", gotAgain.Headers.ETag?.ToString());
    }

    // Since a page of items can't carry each one's ETag.
    [Fact]
    public async Task List_AnswersEachItemsVersion()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);
        using var updated = await UpdateAsync(client, created.Headers.Location!, "\"1\"", Edited());

        var page = await client.GetFromJsonAsync<JsonElement>("/business-items", CancellationToken);

        var item = Assert.Single(page.GetProperty("items").EnumerateArray());
        Assert.Equal(2, item.GetProperty("version").GetInt32());
    }

    [Fact]
    public async Task Update_StoresEveryField_WhoChangedItWhenAndOnWhatDevice_AndAnswersIt()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);
        // As when it was added by someone else, earlier.
        var earlier = TestTokens.Now.AddDays(-1);
        await using (var arranging = _database.NewContext())
        {
            await arranging
                .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
                .ExecuteUpdateAsync(
                    set =>
                        set.SetProperty(i => i.CreatedAt, earlier)
                            .SetProperty(i => i.UpdatedAt, earlier),
                    CancellationToken
                );
        }

        client.DefaultRequestHeaders.UserAgent.ParseAdd(FirefoxOnWindows);
        using var updated = await UpdateAsync(client, created.Headers.Location!, "\"1\"", Edited());

        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        var stored = await StoredAsync();
        Assert.Equal("widget-1", stored.CanonicalId);
        Assert.Equal("Edited widget", stored.Name);
        Assert.Equal(new DateTimeOffset(2027, 1, 1, 9, 0, 0, TimeSpan.Zero), stored.StartsAt);
        Assert.Equal(new DateTimeOffset(2027, 1, 2, 9, 0, 0, TimeSpan.Zero), stored.EndsAt);
        Assert.Equal(-7.25m, stored.Measure);
        Assert.Equal(9, stored.Rank);
        Assert.Equal(BusinessItemTier.C, stored.Tier);
        Assert.Null(stored.Notes);
        Assert.False(stored.IsDraft);
        Assert.Equal(2, stored.Version);
        Assert.Equal(earlier, stored.CreatedAt);
        Assert.Null(stored.CreatedDevice);
        Assert.Equal(TestTokens.Now, stored.UpdatedAt);
        Assert.Equal(stored.CreatedBy, stored.UpdatedBy);
        Assert.Equal("Windows · Firefox", stored.UpdatedDevice);
        using var got = await client.GetAsync(created.Headers.Location, CancellationToken);
        Assert.Equal(
            await updated.Content.ReadAsStringAsync(CancellationToken),
            await got.Content.ReadAsStringAsync(CancellationToken)
        );
    }

    [Theory]
    [InlineData("\"1\"")]
    [InlineData("\"3\"")]
    // Comparing a version is exact, so a weak one, or one that isn't a version, never is it.
    [InlineData("W/\"2\"")]
    [InlineData("2")]
    [InlineData("nonsense")]
    public async Task Update_WithAnotherVersion_GetsAPreconditionFailedProblem_ChangingNothing(
        string ifMatch
    )
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);
        (await UpdateAsync(client, created.Headers.Location!, "\"1\"", Edited()))
            .EnsureSuccessStatusCode()
            .Dispose();

        using var response = await UpdateAsync(
            client,
            created.Headers.Location!,
            ifMatch,
            Edited(name: "Stale")
        );

        Assert.Equal(HttpStatusCode.PreconditionFailed, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("preconditionFailed", problem.GetProperty("code").GetString());
        var stored = await StoredAsync();
        Assert.Equal(("Edited widget", 2), (stored.Name, stored.Version));
    }

    // `*` names no version, and so would overwrite whatever is there.
    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("*")]
    public async Task Update_WithoutAVersion_GetsAPreconditionRequiredProblem_ChangingNothing(
        string? ifMatch
    )
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);

        using var response = await UpdateAsync(
            client,
            created.Headers.Location!,
            ifMatch,
            Edited()
        );

        Assert.Equal(HttpStatusCode.PreconditionRequired, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("preconditionRequired", problem.GetProperty("code").GetString());
        var stored = await StoredAsync();
        Assert.Equal(("Widget", 1), (stored.Name, stored.Version));
    }

    [Fact]
    public async Task Update_WithOneOfSeveralVersions_SavesIt()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);

        using var response = await UpdateAsync(
            client,
            created.Headers.Location!,
            "\"7\", \"1\"",
            Edited()
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // The database decides, so no two saves at once both overwrite one version.
    [Fact]
    public async Task Update_ConcurrentSavesOfOneVersion_SaveOnlyOne()
    {
        const int saves = 8;
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);

        var responses = await Task.WhenAll(
            Enumerable
                .Range(1, saves)
                .Select(n =>
                    UpdateAsync(
                        client,
                        created.Headers.Location!,
                        "\"1\"",
                        Edited(name: $"Save {n}", rank: n)
                    )
                )
        );

        try
        {
            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
            Assert.Equal(
                saves - 1,
                responses.Count(r => r.StatusCode == HttpStatusCode.PreconditionFailed)
            );
            Assert.Equal(2, (await StoredAsync()).Version);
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
    public async Task Update_WithAMistakeInEachField_IsAnErrorOfEach_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);

        using var response = await UpdateAsync(
            client,
            created.Headers.Location!,
            "\"1\"",
            new
            {
                name = "",
                start = "2026-11-17T09:30:00Z",
                end = "2026-11-17T09:29:00Z",
                measure = "twelve",
                rank = 2.5,
                tier = "D",
                notes = (string?)null,
                draft = false,
            }
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal(
            [
                ("end", "beforeStart"),
                ("measure", "invalid"),
                ("name", "required"),
                ("rank", "invalid"),
                ("tier", "invalid"),
            ],
            problem.FieldErrorCodes()
        );
        Assert.Equal(1, (await StoredAsync()).Version);
    }

    [Fact]
    public async Task Update_ToAnotherItemsRank_IsTheRanksError_WhileItsOwnIsFine()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);
        using var other = await CreateAsync(client, "widget-2", rank: 4);

        using var refused = await UpdateAsync(
            client,
            created.Headers.Location!,
            "\"1\"",
            Edited(rank: 4)
        );
        using var kept = await UpdateAsync(
            client,
            created.Headers.Location!,
            "\"1\"",
            Edited(rank: 3)
        );

        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        var problem = await refused.ReadProblemAsync(CancellationToken);
        Assert.Equal([("rank", "taken")], problem.FieldErrorCodes());
        Assert.Equal(HttpStatusCode.OK, kept.StatusCode);
    }

    // The unique index decides, when two items' saves take one rank at once.
    [Fact]
    public async Task Update_ConcurrentSavesOfOneRank_SaveOnlyOne_AndRefuseTheRestByTheField()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var locations = new List<Uri>();
        for (var n = 1; n <= 8; n++)
        {
            using var created = await CreateAsync(client, $"widget-{n}", rank: n);
            locations.Add(created.Headers.Location!);
        }

        var responses = await Task.WhenAll(
            locations.Select(location => UpdateAsync(client, location, "\"1\"", Edited(rank: 100)))
        );

        try
        {
            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
            foreach (var refused in responses.Where(r => r.StatusCode != HttpStatusCode.OK))
            {
                Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
                var problem = await refused.ReadProblemAsync(CancellationToken);
                Assert.Equal([("rank", "taken")], problem.FieldErrorCodes());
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
    public async Task Update_ClearingADraftsFlag_RequiresEveryFieldButNotes_AndSettingItDoesnt()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);

        using var drafted = await UpdateAsync(
            client,
            created.Headers.Location!,
            "\"1\"",
            new { name = "Sketch", draft = true }
        );
        // Its canonical ID, which a draft takes, is required too.
        using var refused = await UpdateAsync(
            client,
            created.Headers.Location!,
            "\"2\"",
            new { name = "Sketch", draft = false }
        );
        using var completed = await UpdateAsync(
            client,
            created.Headers.Location!,
            "\"2\"",
            Edited(canonicalId: "widget-1")
        );

        Assert.Equal(HttpStatusCode.OK, drafted.StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        var problem = await refused.ReadProblemAsync(CancellationToken);
        Assert.Equal(
            [
                ("canonicalId", "required"),
                ("end", "required"),
                ("measure", "required"),
                ("rank", "required"),
                ("start", "required"),
                ("tier", "required"),
            ],
            problem.FieldErrorCodes()
        );
        Assert.Equal(HttpStatusCode.OK, completed.StatusCode);
        Assert.False((await StoredAsync()).IsDraft);
    }

    [Theory]
    [InlineData("gadget-1")]
    [InlineData(null)]
    public async Task Update_OfADraft_ChangesItsCanonicalId_OrLeavesItOut(string? canonicalId)
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateDraftAsync(client, "widget-1");

        using var response = await UpdateAsync(
            client,
            created.Headers.Location!,
            "\"1\"",
            new { canonicalId, draft = true }
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal(canonicalId, body.GetProperty("canonicalId").GetString());
        Assert.Equal(canonicalId, (await StoredAsync(created.Headers.Location!)).CanonicalId);
    }

    // Since a finished item's can't be changed, a client may leave it out, or give it as
    // it is.
    [Theory]
    [InlineData(null)]
    [InlineData("widget-1")]
    public async Task Update_OfAFinishedItem_WithItsCanonicalIdOrNone_KeepsIt(string? canonicalId)
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);

        using var response = await UpdateAsync(
            client,
            created.Headers.Location!,
            "\"1\"",
            Edited(canonicalId: canonicalId)
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("widget-1", (await StoredAsync()).CanonicalId);
    }

    // With every other field's error, so that each shows at once.
    [Fact]
    public async Task Update_OfAFinishedItem_WithAnotherCanonicalId_IsAnUnchangeableError_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);

        using var response = await UpdateAsync(
            client,
            created.Headers.Location!,
            "\"1\"",
            new { canonicalId = "gadget-1", name = "Edited widget" }
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal(("canonicalId", "unchangeable"), problem.FieldErrorCodes()[0]);
        Assert.Contains(("rank", "required"), problem.FieldErrorCodes());
        var stored = await StoredAsync();
        Assert.Equal(("widget-1", 1), (stored.CanonicalId, stored.Version));
    }

    [Fact]
    public async Task Update_OfADraft_ToAFinishedItemsCanonicalIdAndRank_SavesIt()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var finished = await CreateAsync(client, "widget-1", rank: 3);
        using var draft = await CreateDraftAsync(client, "sketch-1");

        using var response = await UpdateAsync(
            client,
            draft.Headers.Location!,
            "\"1\"",
            new
            {
                canonicalId = "WIDGET-1",
                rank = 3,
                draft = true,
            }
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Update_ThatFinishesADraft_WithAFinishedItemsCanonicalIdAndRank_IsAnErrorOfEach_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var finished = await CreateAsync(client, "widget-1", rank: 3);
        using var draft = await CreateDraftAsync(client, "WIDGET-1");

        using var response = await UpdateAsync(
            client,
            draft.Headers.Location!,
            "\"1\"",
            Edited(canonicalId: "WIDGET-1", rank: 3)
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal([("canonicalId", "taken"), ("rank", "taken")], problem.FieldErrorCodes());
        var stored = await StoredAsync(draft.Headers.Location!);
        Assert.Equal((true, 1), (stored.IsDraft, stored.Version));
    }

    // The unique indexes decide, so no two saves at once both finish drafts with one value.
    [Theory]
    [InlineData("rank")]
    [InlineData("canonicalId")]
    public async Task Update_ConcurrentSavesThatFinishDraftsWithOneValue_FinishOnlyOne_AndRefuseTheRestByTheField(
        string field
    )
    {
        const int saves = 8;
        using var client = await _database.CreateJoinedClientAsync();
        var locations = new List<Uri>();
        for (var n = 1; n <= saves; n++)
        {
            using var created = await CreateDraftAsync(client, "widget");
            locations.Add(created.Headers.Location!);
        }

        var responses = await Task.WhenAll(
            locations.Select(
                (location, n) =>
                    UpdateAsync(
                        client,
                        location,
                        "\"1\"",
                        field == "rank"
                            ? Edited(canonicalId: $"widget-{n}", rank: 7)
                            : Edited(canonicalId: "widget", rank: n + 1)
                    )
            )
        );

        try
        {
            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
            foreach (var refused in responses.Where(r => r.StatusCode != HttpStatusCode.OK))
            {
                Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
                var problem = await refused.ReadProblemAsync(CancellationToken);
                Assert.Equal([(field, "taken")], problem.FieldErrorCodes());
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

    // Not `403`, which would say that it exists, nor `428`.
    [Theory]
    [InlineData("\"1\"")]
    [InlineData(null)]
    public async Task Update_AnotherTeamsItem_IsNotFound_ChangingNothing(string? ifMatch)
    {
        using var ada = await _database.CreateJoinedClientAsync("ada");
        using var grace = await _database.CreateJoinedClientAsync("grace");
        using var created = await CreateAsync(ada);

        using var response = await UpdateAsync(grace, created.Headers.Location!, ifMatch, Edited());

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("notFound", problem.GetProperty("code").GetString());
        Assert.Equal(1, (await StoredAsync()).Version);
    }

    private static async Task<HttpResponseMessage> CreateAsync(
        HttpClient client,
        string canonicalId = "widget-1",
        int rank = 3
    )
    {
        var response = await client.PostAsJsonAsync(
            "/business-items",
            new
            {
                canonicalId,
                name = "Widget",
                start = "2026-11-17T09:30:00Z",
                end = "2026-11-17T11:30:00Z",
                measure = "12.5",
                rank,
                tier = "B",
                notes = "Fragile.",
            },
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return response;
    }

    private static async Task<HttpResponseMessage> CreateDraftAsync(
        HttpClient client,
        string canonicalId
    )
    {
        var response = await client.PostAsJsonAsync(
            "/business-items",
            new { canonicalId, draft = true },
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return response;
    }

    // Every field, finished, with the canonical ID that a draft takes, or none, which a
    // finished item keeps.
    private static object Edited(
        string name = "Edited widget",
        int rank = 9,
        string? canonicalId = null
    ) =>
        new
        {
            canonicalId,
            name,
            start = "2027-01-01T09:00:00Z",
            end = "2027-01-02T09:00:00Z",
            measure = "-7.25",
            rank,
            tier = "C",
            notes = (string?)null,
            draft = false,
        };

    private static async Task<HttpResponseMessage> UpdateAsync(
        HttpClient client,
        Uri location,
        string? ifMatch,
        object item
    )
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, location)
        {
            Content = JsonContent.Create(item),
        };
        if (ifMatch is not null)
        {
            // As it is, whether or not it's an entity tag.
            request.Headers.TryAddWithoutValidation("If-Match", ifMatch);
        }

        return await client.SendAsync(request, CancellationToken);
    }

    private async Task<BusinessItem> StoredAsync()
    {
        await using var context = _database.NewContext();
        return await context
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .AsNoTracking()
            .SingleAsync(i => i.CanonicalId == "widget-1", CancellationToken);
    }

    // The item at the location, which ends in its ID.
    private async Task<BusinessItem> StoredAsync(Uri location)
    {
        var id = Guid.Parse(location.OriginalString.Split('/')[^1]);
        await using var context = _database.NewContext();
        return await context
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .AsNoTracking()
            .SingleAsync(i => i.Id == id, CancellationToken);
    }

    private static async Task<int> VersionAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("version")
            .GetInt32();
}
