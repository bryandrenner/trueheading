using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using B2cStarter.HostTesting;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Deleting a subitem, which moves it to its business item's subitem trash, and restoring
/// it, against a real database: what's stored, the version that each names, the trash's
/// list, and the canonical ID and month that a trashed subitem no longer holds.
/// </summary>
public sealed class SubitemTrashTests(ApiDatabaseServer server) : IAsyncLifetime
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
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));
        client.DefaultRequestHeaders.UserAgent.ParseAdd(FirefoxOnWindows);

        using var deleted = await DeleteAsync(client, location, "\"1\"");

        Assert.Equal(HttpStatusCode.OK, deleted.StatusCode);
        Assert.Equal("\"2\"", deleted.Headers.ETag?.ToString());
        var body = await deleted.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal(2, body.GetProperty("version").GetInt32());
        Assert.Equal(TestTokens.Now, body.GetProperty("deletedAt").GetDateTimeOffset());
        var stored = await StoredAsync(location);
        Assert.Equal(TestTokens.Now, stored.DeletedAt);
        Assert.Equal(
            ("March delivery", new DateOnly(2027, 3, 1), 2),
            (stored.Name, stored.Month, stored.Version)
        );
        Assert.Equal(
            (TestTokens.Now, "Windows · Firefox"),
            (stored.UpdatedAt, stored.UpdatedDevice)
        );
    }

    [Fact]
    public async Task Get_AnswersATrashedSubitem_WithWhenItWasDeleted()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateTrashedAsync(client, await CreateBusinessItemAsync(client));

        using var got = await client.GetAsync(location, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, got.StatusCode);
        Assert.Equal("\"2\"", got.Headers.ETag?.ToString());
        var body = await got.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal(TestTokens.Now, body.GetProperty("deletedAt").GetDateTimeOffset());
    }

    [Fact]
    public async Task List_LeavesTheTrashOut_UnlessAskedForIt_ThenListsItAlone()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        await CreateAsync(client, businessItemId, "kept", "2027-03");
        await CreateTrashedAsync(client, businessItemId, "trashed", "2027-04");

        Assert.Equal(["kept"], await CanonicalIdsAsync(client, businessItemId, ""));
        Assert.Equal(["kept"], await CanonicalIdsAsync(client, businessItemId, "trashed=false"));
        Assert.Equal(["trashed"], await CanonicalIdsAsync(client, businessItemId, "trashed=true"));
        Assert.Empty(await CanonicalIdsAsync(client, businessItemId, "canonicalId=trashed"));
        Assert.Empty(await CanonicalIdsAsync(client, businessItemId, "draft=true"));
    }

    // Since a trashed draft has no other list.
    [Fact]
    public async Task List_OfTheTrash_HasDraftsWithFinishedSubitems_UnlessDraftIsGiven()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        await CreateTrashedAsync(client, businessItemId, "finished", "2027-03");
        await CreateTrashedAsync(client, businessItemId, "draft", "2027-04", draft: true);

        Assert.Equal(
            ["finished", "draft"],
            await CanonicalIdsAsync(client, businessItemId, "trashed=true")
        );
        Assert.Equal(
            ["draft"],
            await CanonicalIdsAsync(client, businessItemId, "trashed=true&draft=true")
        );
        Assert.Equal(
            ["finished"],
            await CanonicalIdsAsync(client, businessItemId, "trashed=true&draft=false")
        );
    }

    [Fact]
    public async Task List_OfTheTrash_SortedByWhenEachWasDeleted_PagesWithTheLatestFirst()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        foreach (
            var (canonicalId, month) in new[]
            {
                ("first", "2027-01"),
                ("second", "2027-02"),
                ("third", "2027-03"),
            }
        )
        {
            await CreateTrashedAsync(client, businessItemId, canonicalId, month);
        }

        // As if deleted in the order that they're named, a day apart.
        await using (var arranging = _database.NewContext())
        {
            foreach (var (canonicalId, days) in new[] { ("first", 3), ("second", 2), ("third", 1) })
            {
                await arranging
                    .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
                    .Where(s => s.CanonicalId == canonicalId)
                    .ExecuteUpdateAsync(
                        set => set.SetProperty(s => s.DeletedAt, TestTokens.Now.AddDays(-days)),
                        CancellationToken
                    );
            }
        }

        var firstPage = await PageAsync(
            client,
            businessItemId,
            "trashed=true&sort=-deletedAt&limit=2"
        );
        Assert.Equal(["third", "second"], firstPage.CanonicalIds);
        var secondPage = await PageAsync(
            client,
            businessItemId,
            $"trashed=true&sort=-deletedAt&limit=2&cursor={firstPage.NextCursor}"
        );
        Assert.Equal(["first"], secondPage.CanonicalIds);
        Assert.Null(secondPage.NextCursor);
    }

    [Fact]
    public async Task List_OfTheTrash_HasNoOtherBusinessItemsSubitems()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var otherBusinessItemId = await CreateBusinessItemAsync(client, "widget-2", rank: 4);
        await CreateTrashedAsync(client, businessItemId, "mine", "2027-03");
        await CreateTrashedAsync(client, otherBusinessItemId, "theirs", "2027-03");

        Assert.Equal(["mine"], await CanonicalIdsAsync(client, businessItemId, "trashed=true"));
    }

    [Fact]
    public async Task Restore_BringsItBackAsItWas_AsItsNextVersion()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var location = await CreateTrashedAsync(client, businessItemId);

        using var restored = await RestoreAsync(client, location, "\"2\"");

        Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
        Assert.Equal("\"3\"", restored.Headers.ETag?.ToString());
        var body = await restored.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal(JsonValueKind.Null, body.GetProperty("deletedAt").ValueKind);
        var stored = await StoredAsync(location);
        Assert.Equal(
            (null, false, "March delivery", new DateOnly(2027, 3, 1), 3),
            (stored.DeletedAt, stored.IsDraft, stored.Name, stored.Month, stored.Version)
        );
        Assert.Equal(["march-delivery"], await CanonicalIdsAsync(client, businessItemId, ""));
    }

    [Fact]
    public async Task Update_OfATrashedSubitem_GetsAnInTrashProblem_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateTrashedAsync(client, await CreateBusinessItemAsync(client));

        using var request = new HttpRequestMessage(HttpMethod.Put, location)
        {
            Content = JsonContent.Create(new { name = "Edited", draft = true }),
        };
        request.Headers.TryAddWithoutValidation("If-Match", "\"2\"");
        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("inTrash", problem.GetProperty("code").GetString());
        var stored = await StoredAsync(location);
        Assert.Equal(("March delivery", 2), (stored.Name, stored.Version));
    }

    // Whichever version it names, since it's there already.
    [Theory]
    [InlineData("\"2\"")]
    [InlineData("\"1\"")]
    public async Task Delete_OfATrashedSubitem_GetsAnInTrashProblem_ChangingNothing(string ifMatch)
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateTrashedAsync(client, await CreateBusinessItemAsync(client));

        using var response = await DeleteAsync(client, location, ifMatch);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("inTrash", problem.GetProperty("code").GetString());
        Assert.Equal(2, (await StoredAsync(location)).Version);
    }

    [Fact]
    public async Task Restore_OfASubitemOutOfTheTrash_GetsANotInTrashProblem_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));

        using var response = await RestoreAsync(client, location, "\"1\"");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("notInTrash", problem.GetProperty("code").GetString());
        Assert.Equal(1, (await StoredAsync(location)).Version);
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
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));

        using var response = await DeleteAsync(client, location, ifMatch);

        Assert.Equal(status, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal(code, problem.GetProperty("code").GetString());
        var stored = await StoredAsync(location);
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
        var location = await CreateTrashedAsync(client, await CreateBusinessItemAsync(client));

        using var response = await RestoreAsync(client, location, ifMatch);

        Assert.Equal(status, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal(code, problem.GetProperty("code").GetString());
        var stored = await StoredAsync(location);
        Assert.Equal((TestTokens.Now, 2), (stored.DeletedAt, stored.Version));
    }

    // The database decides, so no two deletes of one version both succeed.
    [Fact]
    public async Task Delete_ConcurrentDeletesOfOneVersion_DeleteOnce()
    {
        const int deletes = 8;
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));

        var responses = await Task.WhenAll(
            Enumerable.Range(1, deletes).Select(_ => DeleteAsync(client, location, "\"1\""))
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
            Assert.Equal(2, (await StoredAsync(location)).Version);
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
    public async Task Create_WithATrashedSubitemsCanonicalIdAndMonth_SavesIt()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        await CreateTrashedAsync(client, businessItemId);

        await CreateAsync(client, businessItemId, "MARCH-DELIVERY", "2027-03");

        Assert.Equal(["MARCH-DELIVERY"], await CanonicalIdsAsync(client, businessItemId, ""));
        Assert.Equal(
            ["march-delivery"],
            await CanonicalIdsAsync(client, businessItemId, "trashed=true")
        );
    }

    [Theory]
    [InlineData("march-delivery", "2027-04", new[] { "canonicalId" })]
    [InlineData("april-delivery", "2027-03", new[] { "month" })]
    [InlineData("MARCH-DELIVERY", "2027-03", new[] { "canonicalId", "month" })]
    public async Task Restore_WhenASubitemOutsideTheTrashHasItsValues_GetsARestoreConflictProblem_NamingEach_ChangingNothing(
        string otherCanonicalId,
        string otherMonth,
        string[] takenFields
    )
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var location = await CreateTrashedAsync(client, businessItemId);
        await CreateAsync(client, businessItemId, otherCanonicalId, otherMonth);

        using var response = await RestoreAsync(client, location, "\"2\"");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("restoreConflict", problem.GetProperty("code").GetString());
        Assert.Equal(
            takenFields.Select(field => (field, (string?)"taken")),
            problem.FieldErrorCodes()
        );
        var stored = await StoredAsync(location);
        Assert.Equal((TestTokens.Now, 2), (stored.DeletedAt, stored.Version));
    }

    // A subitem's values are unique only within its business item.
    [Fact]
    public async Task Restore_WhenAnotherBusinessItemsSubitemHasItsValues_BringsItBack()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var otherBusinessItemId = await CreateBusinessItemAsync(client, "widget-2", rank: 4);
        var location = await CreateTrashedAsync(client, businessItemId);
        await CreateAsync(client, otherBusinessItemId);

        using var restored = await RestoreAsync(client, location, "\"2\"");

        Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
    }

    [Fact]
    public async Task Restore_AsADraft_WhenASubitemOutsideTheTrashHasItsValues_BringsItBackAsADraft_WithThem_AsItsNextVersion()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var location = await CreateTrashedAsync(client, businessItemId);
        await CreateAsync(client, businessItemId);

        using var restored = await RestoreAsync(client, location, "\"2\"", asDraft: "true");

        Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
        Assert.Equal("\"3\"", restored.Headers.ETag?.ToString());
        var body = await restored.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal(JsonValueKind.Null, body.GetProperty("deletedAt").ValueKind);
        Assert.True(body.GetProperty("draft").GetBoolean());
        var stored = await StoredAsync(location);
        Assert.Equal(
            (null, true, "march-delivery", "March delivery", new DateOnly(2027, 3, 1), 3),
            (
                stored.DeletedAt,
                stored.IsDraft,
                stored.CanonicalId,
                stored.Name,
                stored.Month,
                stored.Version
            )
        );
        Assert.Equal(
            ["march-delivery"],
            await CanonicalIdsAsync(client, businessItemId, "draft=true")
        );
    }

    [Fact]
    public async Task Restore_NotAsADraft_BringsItBackAsItWas()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateTrashedAsync(client, await CreateBusinessItemAsync(client));

        using var restored = await RestoreAsync(client, location, "\"2\"", asDraft: "false");

        Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
        var stored = await StoredAsync(location);
        Assert.Equal((null, false), (stored.DeletedAt, stored.IsDraft));
    }

    [Fact]
    public async Task Restore_WithAnAsDraftThatIsntABoolean_IsABadRequest_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateTrashedAsync(client, await CreateBusinessItemAsync(client));

        using var response = await RestoreAsync(client, location, "\"2\"", asDraft: "maybe");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var stored = await StoredAsync(location);
        Assert.Equal(
            (TestTokens.Now, false, 2),
            (stored.DeletedAt, stored.IsDraft, stored.Version)
        );
    }

    // Since a draft holds nothing unique, whatever finished subitems have.
    [Fact]
    public async Task Restore_OfADraftWhoseValuesAFinishedSubitemHas_BringsItBackAsItWas()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var location = await CreateTrashedAsync(
            client,
            businessItemId,
            "march-delivery",
            "2027-03",
            draft: true
        );
        await CreateAsync(client, businessItemId);

        using var response = await RestoreAsync(client, location, "\"2\"");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var stored = await StoredAsync(location);
        Assert.Equal(
            (null, true, "march-delivery", new DateOnly(2027, 3, 1)),
            (stored.DeletedAt, stored.IsDraft, stored.CanonicalId, stored.Month)
        );
    }

    // The unique indexes decide, so no two restores at once both bring back one value.
    [Theory]
    [InlineData("month")]
    [InlineData("canonicalId")]
    public async Task Restore_ConcurrentRestoresOfOneValue_RestoreOnlyOne_AndRefuseTheRestByTheField(
        string field
    )
    {
        const int restores = 8;
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var locations = new List<Uri>();
        for (var n = 1; n <= restores; n++)
        {
            locations.Add(
                field == "month"
                    ? await CreateTrashedAsync(client, businessItemId, $"delivery-{n}", "2027-03")
                    : await CreateTrashedAsync(client, businessItemId, "delivery", $"2027-{n:00}")
            );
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

    [Fact]
    public async Task DeleteAndRestore_UnderAnotherBusinessItem_AreNotFound_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var otherBusinessItemId = await CreateBusinessItemAsync(client, "widget-2", rank: 4);
        var location = await CreateAsync(client, businessItemId);
        var elsewhere = new Uri(
            location.OriginalString.Replace(
                businessItemId.ToString(),
                otherBusinessItemId.ToString(),
                StringComparison.Ordinal
            ),
            UriKind.Relative
        );

        using var deleted = await DeleteAsync(client, elsewhere, "\"1\"");
        using var restored = await RestoreAsync(client, elsewhere, "\"1\"");

        Assert.Equal(HttpStatusCode.NotFound, deleted.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, restored.StatusCode);
        var stored = await StoredAsync(location);
        Assert.Equal((null, 1), (stored.DeletedAt, stored.Version));
    }

    // Not `403`, which would say that it exists.
    [Fact]
    public async Task DeleteAndRestore_OfAnotherTeamsSubitem_AreNotFound_ChangingNothing()
    {
        using var ada = await _database.CreateJoinedClientAsync("ada");
        using var grace = await _database.CreateJoinedClientAsync("grace");
        var location = await CreateAsync(ada, await CreateBusinessItemAsync(ada));

        using var deleted = await DeleteAsync(grace, location, "\"1\"");
        using var restored = await RestoreAsync(grace, location, "\"1\"");

        Assert.Equal(HttpStatusCode.NotFound, deleted.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, restored.StatusCode);
        var stored = await StoredAsync(location);
        Assert.Equal((null, 1), (stored.DeletedAt, stored.Version));
    }

    private sealed record Page(IReadOnlyList<string?> CanonicalIds, string? NextCursor);

    private static async Task<Guid> CreateBusinessItemAsync(
        HttpClient client,
        string canonicalId = "widget-1",
        int rank = 3
    )
    {
        using var response = await client.PostAsJsonAsync(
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
            },
            CancellationToken
        );
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("id")
            .GetGuid();
    }

    // Its location, which ends in its ID.
    private static async Task<Uri> CreateAsync(
        HttpClient client,
        Guid businessItemId,
        string canonicalId = "march-delivery",
        string month = "2027-03",
        bool draft = false
    )
    {
        using var response = await client.PostAsJsonAsync(
            $"/business-items/{businessItemId}/subitems",
            new
            {
                canonicalId,
                name = "March delivery",
                month,
                draft,
            },
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return response.Headers.Location!;
    }

    // In the trash, as its second version.
    private static async Task<Uri> CreateTrashedAsync(
        HttpClient client,
        Guid businessItemId,
        string canonicalId = "march-delivery",
        string month = "2027-03",
        bool draft = false
    )
    {
        var location = await CreateAsync(client, businessItemId, canonicalId, month, draft);
        (await DeleteAsync(client, location, "\"1\"")).EnsureSuccessStatusCode().Dispose();
        return location;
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
