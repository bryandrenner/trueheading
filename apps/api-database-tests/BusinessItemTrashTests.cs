using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using B2cStarter.HostTesting;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Deleting a BusinessItem, which moves it to the trash, and restoring it, against a real
/// database: what's stored, the version that each names, the trash's list, and the
/// canonical ID and rank that a trashed item no longer holds.
/// </summary>
public sealed class BusinessItemTrashTests(ApiDatabaseServer server) : IAsyncLifetime
{
    private const string FirefoxOnWindows =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0";

    private readonly ApiDatabaseFixture _database = new(server);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task Delete_MovesItToTheTrash_AsItsNextVersion_AndAnswersIt()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);
        client.DefaultRequestHeaders.UserAgent.ParseAdd(FirefoxOnWindows);

        using var deleted = await DeleteAsync(client, created.Headers.Location!, "\"1\"");

        Assert.Equal(HttpStatusCode.OK, deleted.StatusCode);
        Assert.Equal("\"2\"", deleted.Headers.ETag?.ToString());
        var body = await deleted.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal(2, body.GetProperty("version").GetInt32());
        Assert.Equal(TestTokens.Now, body.GetProperty("deletedAt").GetDateTimeOffset());
        var stored = await StoredAsync();
        Assert.Equal(TestTokens.Now, stored.DeletedAt);
        Assert.Equal(("Widget", 3, 2), (stored.Name, stored.Rank, stored.Version));
        Assert.Equal(
            (TestTokens.Now, "Windows · Firefox"),
            (stored.UpdatedAt, stored.UpdatedDevice)
        );
    }

    [Fact]
    public async Task Get_AnswersATrashedItem_WithWhenItWasDeleted()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);
        (await DeleteAsync(client, created.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();

        using var got = await client.GetAsync(created.Headers.Location, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, got.StatusCode);
        Assert.Equal("\"2\"", got.Headers.ETag?.ToString());
        var body = await got.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal(TestTokens.Now, body.GetProperty("deletedAt").GetDateTimeOffset());
    }

    [Fact]
    public async Task List_LeavesTheTrashOut_UnlessAskedForIt_ThenListsItAlone()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var kept = await CreateAsync(client, "kept", rank: 1);
        using var trashed = await CreateAsync(client, "trashed", rank: 2);
        (await DeleteAsync(client, trashed.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();

        Assert.Equal(["kept"], await CanonicalIdsAsync(client, "/business-items"));
        Assert.Equal(["kept"], await CanonicalIdsAsync(client, "/business-items?trashed=false"));
        Assert.Equal(["trashed"], await CanonicalIdsAsync(client, "/business-items?trashed=true"));
        Assert.Empty(await CanonicalIdsAsync(client, "/business-items?canonicalId=trashed"));
    }

    // Since a trashed draft has no other list.
    [Fact]
    public async Task List_OfTheTrash_HasDraftsWithFinishedItems_UnlessDraftIsGiven()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var finished = await CreateAsync(client, "finished", rank: 1);
        using var draft = await client.PostAsJsonAsync(
            "/business-items",
            new { canonicalId = "draft", draft = true },
            CancellationToken
        );
        foreach (var created in new[] { finished, draft })
        {
            (await DeleteAsync(client, created.Headers.Location!, "\"1\""))
                .EnsureSuccessStatusCode()
                .Dispose();
        }

        Assert.Equal(
            ["draft", "finished"],
            await CanonicalIdsAsync(client, "/business-items?trashed=true")
        );
        Assert.Equal(
            ["draft"],
            await CanonicalIdsAsync(client, "/business-items?trashed=true&draft=true")
        );
        Assert.Equal(
            ["finished"],
            await CanonicalIdsAsync(client, "/business-items?trashed=true&draft=false")
        );
    }

    [Fact]
    public async Task List_OfTheTrash_SortsByWhenEachWasDeleted()
    {
        using var client = await _database.CreateJoinedClientAsync();
        foreach (var (canonicalId, rank) in new[] { ("first", 1), ("second", 2), ("third", 3) })
        {
            using var created = await CreateAsync(client, canonicalId, rank);
            (await DeleteAsync(client, created.Headers.Location!, "\"1\""))
                .EnsureSuccessStatusCode()
                .Dispose();
        }

        // As if deleted in the order that they're named, a day apart.
        await using (var arranging = _database.NewContext())
        {
            foreach (var (canonicalId, days) in new[] { ("first", 3), ("second", 2), ("third", 1) })
            {
                await arranging
                    .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
                    .Where(i => i.CanonicalId == canonicalId)
                    .ExecuteUpdateAsync(
                        set => set.SetProperty(i => i.DeletedAt, TestTokens.Now.AddDays(-days)),
                        CancellationToken
                    );
            }
        }

        Assert.Equal(
            ["third", "second", "first"],
            await CanonicalIdsAsync(client, "/business-items?trashed=true&sort=-deletedAt")
        );
        // A page at a time, too.
        var firstPage = await client.GetFromJsonAsync<JsonElement>(
            "/business-items?trashed=true&sort=-deletedAt&limit=2",
            CancellationToken
        );
        var cursor = firstPage.GetProperty("nextCursor").GetString();
        Assert.Equal(
            ["first"],
            await CanonicalIdsAsync(
                client,
                $"/business-items?trashed=true&sort=-deletedAt&limit=2&cursor={cursor}"
            )
        );
    }

    [Fact]
    public async Task Restore_BringsItBackAsItWas_AsItsNextVersion()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);
        (await DeleteAsync(client, created.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();

        using var restored = await RestoreAsync(client, created.Headers.Location!, "\"2\"");

        Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
        Assert.Equal("\"3\"", restored.Headers.ETag?.ToString());
        var body = await restored.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal(JsonValueKind.Null, body.GetProperty("deletedAt").ValueKind);
        var stored = await StoredAsync();
        Assert.Null(stored.DeletedAt);
        Assert.Equal(
            ("Widget", 3, "Fragile.", 3),
            (stored.Name, stored.Rank, stored.Notes, stored.Version)
        );
        Assert.Equal(["widget-1"], await CanonicalIdsAsync(client, "/business-items"));
    }

    [Fact]
    public async Task Update_OfATrashedItem_GetsAnInTrashProblem_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);
        (await DeleteAsync(client, created.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();

        using var request = new HttpRequestMessage(HttpMethod.Put, created.Headers.Location)
        {
            Content = JsonContent.Create(new { name = "Edited", draft = true }),
        };
        request.Headers.TryAddWithoutValidation("If-Match", "\"2\"");
        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("inTrash", problem.GetProperty("code").GetString());
        var stored = await StoredAsync();
        Assert.Equal(("Widget", 2), (stored.Name, stored.Version));
    }

    // Whichever version it names, since it's there already.
    [Theory]
    [InlineData("\"2\"")]
    [InlineData("\"1\"")]
    public async Task Delete_OfATrashedItem_GetsAnInTrashProblem_ChangingNothing(string ifMatch)
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);
        (await DeleteAsync(client, created.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();

        using var response = await DeleteAsync(client, created.Headers.Location!, ifMatch);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("inTrash", problem.GetProperty("code").GetString());
        Assert.Equal(2, (await StoredAsync()).Version);
    }

    [Fact]
    public async Task Restore_OfAnItemOutOfTheTrash_GetsANotInTrashProblem_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);

        using var response = await RestoreAsync(client, created.Headers.Location!, "\"1\"");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("notInTrash", problem.GetProperty("code").GetString());
        Assert.Equal(1, (await StoredAsync()).Version);
    }

    [Theory]
    [InlineData(null, HttpStatusCode.PreconditionRequired, "preconditionRequired")]
    [InlineData("*", HttpStatusCode.PreconditionRequired, "preconditionRequired")]
    [InlineData("\"2\"", HttpStatusCode.PreconditionFailed, "preconditionFailed")]
    public async Task Delete_WithoutTheCurrentVersion_IsRefused_ChangingNothing(
        string? ifMatch,
        HttpStatusCode status,
        string code
    )
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);

        using var response = await DeleteAsync(client, created.Headers.Location!, ifMatch);

        Assert.Equal(status, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal(code, problem.GetProperty("code").GetString());
        var stored = await StoredAsync();
        Assert.Equal((null, 1), (stored.DeletedAt, stored.Version));
    }

    [Theory]
    [InlineData(null, HttpStatusCode.PreconditionRequired, "preconditionRequired")]
    [InlineData("*", HttpStatusCode.PreconditionRequired, "preconditionRequired")]
    [InlineData("\"1\"", HttpStatusCode.PreconditionFailed, "preconditionFailed")]
    public async Task Restore_WithoutTheCurrentVersion_IsRefused_ChangingNothing(
        string? ifMatch,
        HttpStatusCode status,
        string code
    )
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);
        (await DeleteAsync(client, created.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();

        using var response = await RestoreAsync(client, created.Headers.Location!, ifMatch);

        Assert.Equal(status, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal(code, problem.GetProperty("code").GetString());
        var stored = await StoredAsync();
        Assert.Equal((TestTokens.Now, 2), (stored.DeletedAt, stored.Version));
    }

    // The database decides, so no two deletes of one version both succeed.
    [Fact]
    public async Task Delete_ConcurrentDeletesOfOneVersion_DeleteOnce()
    {
        const int deletes = 8;
        using var client = await _database.CreateJoinedClientAsync();
        using var created = await CreateAsync(client);

        var responses = await Task.WhenAll(
            Enumerable
                .Range(1, deletes)
                .Select(_ => DeleteAsync(client, created.Headers.Location!, "\"1\""))
        );

        try
        {
            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
            Assert.All(
                responses.Where(r => r.StatusCode != HttpStatusCode.OK),
                r =>
                    Assert.Contains(
                        r.StatusCode,
                        new[] { HttpStatusCode.PreconditionFailed, HttpStatusCode.Conflict }
                    )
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
    public async Task Create_WithATrashedItemsCanonicalIdAndRank_SavesIt()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var trashed = await CreateAsync(client);
        (await DeleteAsync(client, trashed.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();

        using var created = await CreateAsync(client, "WIDGET-1", rank: 3);

        Assert.Equal(["WIDGET-1"], await CanonicalIdsAsync(client, "/business-items"));
        Assert.Equal(["widget-1"], await CanonicalIdsAsync(client, "/business-items?trashed=true"));
    }

    [Fact]
    public async Task Update_ToATrashedItemsRank_SavesIt()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var trashed = await CreateAsync(client, "trashed", rank: 7);
        (await DeleteAsync(client, trashed.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();
        using var created = await CreateAsync(client);

        using var request = new HttpRequestMessage(HttpMethod.Put, created.Headers.Location)
        {
            Content = JsonContent.Create(
                new
                {
                    name = "Widget",
                    start = "2026-11-17T09:30:00Z",
                    end = "2026-11-17T11:30:00Z",
                    measure = "12.5",
                    rank = 7,
                    tier = "B",
                }
            ),
        };
        request.Headers.TryAddWithoutValidation("If-Match", "\"1\"");
        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(7, (await StoredAsync()).Rank);
    }

    [Theory]
    [InlineData("widget-1", 4, new[] { "canonicalId" })]
    [InlineData("widget-2", 3, new[] { "rank" })]
    [InlineData("WIDGET-1", 3, new[] { "canonicalId", "rank" })]
    public async Task Restore_WhenAnItemOutsideTheTrashHasItsValues_GetsARestoreConflictProblem_NamingEach_ChangingNothing(
        string otherCanonicalId,
        int otherRank,
        string[] takenFields
    )
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var trashed = await CreateAsync(client);
        (await DeleteAsync(client, trashed.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();
        using var other = await CreateAsync(client, otherCanonicalId, otherRank);

        using var response = await RestoreAsync(client, trashed.Headers.Location!, "\"2\"");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("restoreConflict", problem.GetProperty("code").GetString());
        Assert.Equal(
            takenFields.Select(field => (field, (string?)"taken")),
            problem.FieldErrorCodes()
        );
        Assert.Equal(
            takenFields,
            problem.GetProperty("errors").EnumerateObject().Select(field => field.Name)
        );
        var stored = await StoredAsync(trashed.Headers.Location!);
        Assert.Equal((TestTokens.Now, 2), (stored.DeletedAt, stored.Version));
    }

    [Fact]
    public async Task Restore_AsADraft_WhenAnItemOutsideTheTrashHasItsValues_BringsItBackAsADraft_WithThem_AsItsNextVersion()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var trashed = await CreateAsync(client);
        (await DeleteAsync(client, trashed.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();
        using var other = await CreateAsync(client);

        using var restored = await RestoreAsync(
            client,
            trashed.Headers.Location!,
            "\"2\"",
            asDraft: "true"
        );

        Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
        Assert.Equal("\"3\"", restored.Headers.ETag?.ToString());
        var body = await restored.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal(JsonValueKind.Null, body.GetProperty("deletedAt").ValueKind);
        Assert.True(body.GetProperty("draft").GetBoolean());
        var stored = await StoredAsync(trashed.Headers.Location!);
        Assert.Equal(
            (null, true, "widget-1", "Widget", 3, "Fragile.", 3),
            (
                stored.DeletedAt,
                stored.IsDraft,
                stored.CanonicalId,
                stored.Name,
                stored.Rank,
                stored.Notes,
                stored.Version
            )
        );
        Assert.Equal(["widget-1"], await CanonicalIdsAsync(client, "/business-items?draft=true"));
    }

    [Fact]
    public async Task Restore_AsADraft_WhenNothingHasItsValues_StillBringsItBackAsADraft()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var trashed = await CreateAsync(client);
        (await DeleteAsync(client, trashed.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();

        using var restored = await RestoreAsync(
            client,
            trashed.Headers.Location!,
            "\"2\"",
            asDraft: "true"
        );

        Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
        Assert.True((await StoredAsync()).IsDraft);
    }

    [Fact]
    public async Task Restore_NotAsADraft_BringsItBackAsItWas()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var trashed = await CreateAsync(client);
        (await DeleteAsync(client, trashed.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();

        using var restored = await RestoreAsync(
            client,
            trashed.Headers.Location!,
            "\"2\"",
            asDraft: "false"
        );

        Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
        var stored = await StoredAsync();
        Assert.Equal((null, false), (stored.DeletedAt, stored.IsDraft));
    }

    [Fact]
    public async Task Restore_WithAnAsDraftThatIsntABoolean_IsABadRequest_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var trashed = await CreateAsync(client);
        (await DeleteAsync(client, trashed.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();

        using var response = await RestoreAsync(
            client,
            trashed.Headers.Location!,
            "\"2\"",
            asDraft: "maybe"
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var stored = await StoredAsync();
        Assert.Equal(
            (TestTokens.Now, false, 2),
            (stored.DeletedAt, stored.IsDraft, stored.Version)
        );
    }

    // Since a draft holds nothing unique, whatever finished items have.
    [Fact]
    public async Task Restore_OfADraftWhoseValuesAFinishedItemHas_BringsItBackAsItWas()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var draft = await client.PostAsJsonAsync(
            "/business-items",
            new
            {
                canonicalId = "widget-1",
                rank = 3,
                draft = true,
            },
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.Created, draft.StatusCode);
        (await DeleteAsync(client, draft.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();
        using var other = await CreateAsync(client, "widget-1", rank: 3);

        using var response = await RestoreAsync(client, draft.Headers.Location!, "\"2\"");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var stored = await StoredAsync(draft.Headers.Location!);
        Assert.Equal(
            (null, true, "widget-1", 3),
            (stored.DeletedAt, stored.IsDraft, stored.CanonicalId, stored.Rank)
        );
    }

    [Fact]
    public async Task Restore_OfAnItemWhoseValuesOnlyTheTrashHas_BringsItBack()
    {
        using var client = await _database.CreateJoinedClientAsync();
        using var first = await CreateAsync(client);
        (await DeleteAsync(client, first.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();
        using var second = await CreateAsync(client);
        (await DeleteAsync(client, second.Headers.Location!, "\"1\""))
            .EnsureSuccessStatusCode()
            .Dispose();

        using var restored = await RestoreAsync(client, first.Headers.Location!, "\"2\"");

        Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
        Assert.Equal(["widget-1"], await CanonicalIdsAsync(client, "/business-items"));
        Assert.Equal(["widget-1"], await CanonicalIdsAsync(client, "/business-items?trashed=true"));
    }

    // The unique indexes decide, so no two restores at once both bring back one value.
    [Theory]
    [InlineData("rank")]
    [InlineData("canonicalId")]
    public async Task Restore_ConcurrentRestoresOfOneValue_RestoreOnlyOne_AndRefuseTheRestByTheField(
        string field
    )
    {
        const int restores = 8;
        using var client = await _database.CreateJoinedClientAsync();
        var locations = new List<Uri>();
        for (var n = 1; n <= restores; n++)
        {
            using var created =
                field == "rank"
                    ? await CreateAsync(client, $"widget-{n}", rank: 7)
                    : await CreateAsync(client, "widget", rank: n);
            (await DeleteAsync(client, created.Headers.Location!, "\"1\""))
                .EnsureSuccessStatusCode()
                .Dispose();
            locations.Add(created.Headers.Location!);
        }

        var responses = await Task.WhenAll(
            locations.Select(location => RestoreAsync(client, location, "\"2\""))
        );

        try
        {
            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
            foreach (var refused in responses.Where(r => r.StatusCode != HttpStatusCode.OK))
            {
                Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
                var problem = await refused.ReadProblemAsync(CancellationToken);
                Assert.Equal("restoreConflict", problem.GetProperty("code").GetString());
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

    // Not `403`, which would say that it exists.
    [Fact]
    public async Task DeleteAndRestore_OfAnotherTeamsItem_AreNotFound_ChangingNothing()
    {
        using var ada = await _database.CreateJoinedClientAsync("ada");
        using var grace = await _database.CreateJoinedClientAsync("grace");
        using var created = await CreateAsync(ada);

        using var deleted = await DeleteAsync(grace, created.Headers.Location!, "\"1\"");
        using var restored = await RestoreAsync(grace, created.Headers.Location!, "\"1\"");

        Assert.Equal(HttpStatusCode.NotFound, deleted.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, restored.StatusCode);
        var stored = await StoredAsync();
        Assert.Equal((null, 1), (stored.DeletedAt, stored.Version));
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

    private static Task<HttpResponseMessage> DeleteAsync(
        HttpClient client,
        Uri location,
        string? ifMatch
    ) => SendAsync(client, HttpMethod.Delete, location, ifMatch);

    // As it was, or with `asDraft` as it's given, such as `true`.
    private static Task<HttpResponseMessage> RestoreAsync(
        HttpClient client,
        Uri location,
        string? ifMatch,
        string? asDraft = null
    ) =>
        SendAsync(
            client,
            HttpMethod.Post,
            new Uri(
                asDraft is null
                    ? $"{location}/restore"
                    : $"{location}/restore?asDraft={Uri.EscapeDataString(asDraft)}",
                UriKind.Relative
            ),
            ifMatch
        );

    private static async Task<HttpResponseMessage> SendAsync(
        HttpClient client,
        HttpMethod method,
        Uri location,
        string? ifMatch
    )
    {
        using var request = new HttpRequestMessage(method, location);
        if (ifMatch is not null)
        {
            // As it is, whether or not it's an entity tag.
            request.Headers.TryAddWithoutValidation("If-Match", ifMatch);
        }

        return await client.SendAsync(request, CancellationToken);
    }

    // The only item whose canonical ID is `widget-1`.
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

    private static async Task<List<string>> CanonicalIdsAsync(HttpClient client, string uri)
    {
        var page = await client.GetFromJsonAsync<JsonElement>(uri, CancellationToken);
        return
        [
            .. page.GetProperty("items")
                .EnumerateArray()
                .Select(item => item.GetProperty("canonicalId").GetString()!),
        ];
    }
}
