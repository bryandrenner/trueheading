using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using B2cStarter.HostTesting;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// A subitem's drafts, against a real database: what a draft may leave out, which is
/// anything, what it may share, which is anything, since drafts hold nothing unique, what
/// finishing one requires, even when several are finished at once, and how the drafts are
/// listed, apart from the finished subitems.
/// </summary>
public sealed class SubitemDraftsTests(ApiDatabaseServer server) : IAsyncLifetime
{
    private readonly ApiDatabaseFixture _database = new(server);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task Create_ADraftWithNothing_StoresIt_AndAnswersWhatItLeftOutAsNull()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);

        using var response = await CreateAsync(client, businessItemId, new { draft = true });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.True(body.GetProperty("draft").GetBoolean());
        Assert.Equal(JsonValueKind.Null, body.GetProperty("canonicalId").ValueKind);
        Assert.Equal(JsonValueKind.Null, body.GetProperty("name").ValueKind);
        Assert.Equal(JsonValueKind.Null, body.GetProperty("month").ValueKind);
        var stored = await StoredAsync(response.Headers.Location!);
        Assert.True(stored.IsDraft);
        Assert.Equal((null, null, null), (stored.CanonicalId, stored.Name, stored.Month));
    }

    [Fact]
    public async Task Create_AFinishedSubitem_AnswersThatItIsnt()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);

        using var response = await CreateAsync(client, businessItemId, Finished());

        var body = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.False(body.GetProperty("draft").GetBoolean());
    }

    // Only "required" is relaxed.
    [Fact]
    public async Task Create_ADraft_IsStillCheckedForWhatItHas()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);

        using var response = await CreateAsync(
            client,
            businessItemId,
            new
            {
                canonicalId = "-x",
                month = "March",
                draft = true,
            }
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal([("canonicalId", "invalid"), ("month", "invalid")], problem.FieldErrorCodes());
    }

    // Since drafts hold nothing unique, neither among themselves, nor with a finished one.
    [Fact]
    public async Task Create_DraftsWithAFinishedSubitemsCanonicalIdAndMonth_SavesEach()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        using var finished = await CreateAsync(client, businessItemId, Finished());

        using var first = await CreateAsync(client, businessItemId, Finished(draft: true));
        using var second = await CreateAsync(client, businessItemId, Finished(draft: true));

        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.Created, second.StatusCode);
    }

    [Theory]
    [InlineData("april-delivery")]
    [InlineData(null)]
    public async Task Update_OfADraft_ChangesItsCanonicalId_OrLeavesItOut(string? canonicalId)
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        using var created = await CreateAsync(client, businessItemId, Finished(draft: true));

        using var response = await UpdateAsync(
            client,
            created.Headers.Location!,
            new
            {
                canonicalId,
                name = "April delivery",
                draft = true,
            }
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var stored = await StoredAsync(created.Headers.Location!);
        Assert.Equal(
            (canonicalId, "April delivery", (DateOnly?)null, true),
            (stored.CanonicalId, stored.Name, stored.Month, stored.IsDraft)
        );
    }

    [Fact]
    public async Task Update_ThatFinishesADraft_RequiresEachField_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        using var created = await CreateAsync(client, businessItemId, new { draft = true });

        using var response = await UpdateAsync(client, created.Headers.Location!, new { });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal(
            [("canonicalId", "required"), ("month", "required"), ("name", "required")],
            problem.FieldErrorCodes()
        );
        Assert.True((await StoredAsync(created.Headers.Location!)).IsDraft);
    }

    [Fact]
    public async Task Update_ThatFinishesADraft_TakesItsCanonicalId()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        using var created = await CreateAsync(client, businessItemId, new { draft = true });

        using var response = await UpdateAsync(
            client,
            created.Headers.Location!,
            Finished(canonicalId: "april-delivery")
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.False(body.GetProperty("draft").GetBoolean());
        Assert.Equal("april-delivery", body.GetProperty("canonicalId").GetString());
        Assert.Equal(
            ["april-delivery"],
            await CanonicalIdsAsync(client, businessItemId, "canonicalId=april-delivery")
        );
    }

    [Fact]
    public async Task Update_ThatFinishesADraft_WithAFinishedSubitemsCanonicalIdAndMonth_IsAnErrorOfEach_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        using var finished = await CreateAsync(client, businessItemId, Finished());
        using var draft = await CreateAsync(client, businessItemId, Finished(draft: true));

        using var response = await UpdateAsync(client, draft.Headers.Location!, Finished());

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal([("canonicalId", "taken"), ("month", "taken")], problem.FieldErrorCodes());
        Assert.True((await StoredAsync(draft.Headers.Location!)).IsDraft);
    }

    // The unique indexes decide, so no two saves at once both finish drafts with one value.
    [Theory]
    [InlineData("month")]
    [InlineData("canonicalId")]
    public async Task Update_ConcurrentSavesThatFinishDraftsWithOneValue_FinishOnlyOne_AndRefuseTheRestByTheField(
        string field
    )
    {
        const int saves = 8;
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var locations = new List<Uri>();
        for (var n = 1; n <= saves; n++)
        {
            using var created = await CreateAsync(client, businessItemId, new { draft = true });
            locations.Add(created.Headers.Location!);
        }

        var responses = await Task.WhenAll(
            locations.Select(
                (location, n) =>
                    UpdateAsync(
                        client,
                        location,
                        field == "month"
                            ? Finished(canonicalId: $"delivery-{n}", month: "2029-12")
                            : Finished(canonicalId: "delivery", month: $"2027-{n + 1:00}")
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

    // Its canonical ID and month are free for another finished subitem then.
    [Fact]
    public async Task Update_ThatSavesAFinishedSubitemAsADraft_KeepsItsCanonicalId_AndLeavesTheFinishedOnes()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        using var created = await CreateAsync(client, businessItemId, Finished());

        using var response = await UpdateAsync(
            client,
            created.Headers.Location!,
            new { name = "March delivery", draft = true }
        );
        using var another = await CreateAsync(client, businessItemId, Finished());

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var stored = await StoredAsync(created.Headers.Location!);
        Assert.Equal(("march-delivery", true), (stored.CanonicalId, stored.IsDraft));
        Assert.Equal(HttpStatusCode.Created, another.StatusCode);
    }

    [Fact]
    public async Task List_HasOnlyFinishedSubitems_UnlessDraftIsGiven_AndThenOnlyDrafts()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        using var finished = await CreateAsync(client, businessItemId, Finished());
        using var draft = await CreateAsync(
            client,
            businessItemId,
            Finished(canonicalId: "april-delivery", draft: true)
        );

        Assert.Equal(["march-delivery"], await CanonicalIdsAsync(client, businessItemId, ""));
        Assert.Equal(
            ["march-delivery"],
            await CanonicalIdsAsync(client, businessItemId, "draft=false")
        );
        Assert.Equal(
            ["april-delivery"],
            await CanonicalIdsAsync(client, businessItemId, "draft=true")
        );
    }

    // So that a draft's page, which is found by its ID, isn't found at a canonical ID.
    [Fact]
    public async Task List_ByCanonicalId_FindsNoDraft()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        using var draft = await CreateAsync(client, businessItemId, Finished(draft: true));

        Assert.Empty(await CanonicalIdsAsync(client, businessItemId, "canonicalId=march-delivery"));
    }

    [Fact]
    public async Task List_OfDrafts_SortedByWhenEachWasChanged_PagesWithTheLatestFirst()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        foreach (var canonicalId in new[] { "first", "second", "third" })
        {
            using var created = await CreateAsync(
                client,
                businessItemId,
                new { canonicalId, draft = true }
            );
        }

        // As if changed in the order that they're named, a day apart.
        await using (var arranging = _database.NewContext())
        {
            foreach (var (canonicalId, days) in new[] { ("first", 3), ("second", 2), ("third", 1) })
            {
                await arranging
                    .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
                    .Where(s => s.CanonicalId == canonicalId)
                    .ExecuteUpdateAsync(
                        set => set.SetProperty(s => s.UpdatedAt, TestTokens.Now.AddDays(-days)),
                        CancellationToken
                    );
            }
        }

        var first = await PageAsync(client, businessItemId, "draft=true&sort=-updatedAt&limit=2");
        var rest = await PageAsync(
            client,
            businessItemId,
            $"draft=true&sort=-updatedAt&limit=2&cursor={first.NextCursor}"
        );

        Assert.Equal(["third", "second"], first.CanonicalIds);
        Assert.Equal(["first"], rest.CanonicalIds);
        Assert.Null(rest.NextCursor);
    }

    private sealed record Page(IReadOnlyList<string?> CanonicalIds, string? NextCursor);

    private static object Finished(
        string canonicalId = "march-delivery",
        string month = "2027-03",
        bool draft = false
    ) =>
        new
        {
            canonicalId,
            name = "March delivery",
            month,
            draft,
        };

    private static async Task<Guid> CreateBusinessItemAsync(HttpClient client)
    {
        using var response = await client.PostAsJsonAsync(
            "/business-items",
            new
            {
                canonicalId = "widget-1",
                name = "Widget",
                start = "2026-11-17T09:30:00Z",
                end = "2026-11-17T11:30:00Z",
                measure = "12.5",
                rank = 3,
                tier = "B",
            },
            CancellationToken
        );
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("id")
            .GetGuid();
    }

    private static Task<HttpResponseMessage> CreateAsync(
        HttpClient client,
        Guid businessItemId,
        object subitem
    ) =>
        client.PostAsJsonAsync(
            $"/business-items/{businessItemId}/subitems",
            subitem,
            CancellationToken
        );

    // Over the version that each test's subitem has, which is its first.
    private static async Task<HttpResponseMessage> UpdateAsync(
        HttpClient client,
        Uri location,
        object subitem
    )
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, location)
        {
            Content = JsonContent.Create(subitem),
        };
        request.Headers.TryAddWithoutValidation("If-Match", "\"1\"");
        return await client.SendAsync(request, CancellationToken);
    }

    private static async Task<Page> PageAsync(HttpClient client, Guid businessItemId, string query)
    {
        using var response = await client.GetAsync(
            $"/business-items/{businessItemId}/subitems?{query}",
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        return new Page(
            [
                .. page.GetProperty("items")
                    .EnumerateArray()
                    .Select(s => s.GetProperty("canonicalId").GetString()),
            ],
            page.GetProperty("nextCursor").GetString()
        );
    }

    private static async Task<IReadOnlyList<string?>> CanonicalIdsAsync(
        HttpClient client,
        Guid businessItemId,
        string query
    ) => (await PageAsync(client, businessItemId, query)).CanonicalIds;

    // The subitem at the location, which ends in its ID.
    private async Task<Subitem> StoredAsync(Uri location)
    {
        var id = Guid.Parse(location.OriginalString.Split('/')[^1]);
        await using var context = _database.NewContext();
        return await context
            .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .AsNoTracking()
            .SingleAsync(s => s.Id == id, CancellationToken);
    }
}
