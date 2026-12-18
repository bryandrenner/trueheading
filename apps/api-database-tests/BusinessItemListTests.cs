using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using B2cStarter.HostTesting;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Finding BusinessItems against a real database: sorting by each field, in both
/// directions, with drafts' empty fields, filtering, drafts apart from finished items, and
/// paging with a cursor, which
/// neither repeats nor skips an item while others are added, and which no other list
/// takes.
/// </summary>
public sealed class BusinessItemListTests(ApiDatabaseServer server) : IAsyncLifetime
{
    private const int DefaultLimit = 25;

    private readonly ApiDatabaseFixture _database = new(server);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task List_WithoutASort_IsByCanonicalId_IgnoringCase()
    {
        using var client = await _database.CreateJoinedClientAsync();
        await CreateAsync(client, Item("Cedar", 1));
        await CreateAsync(client, Item("aurora", 2));
        await CreateAsync(client, Item("basil", 3));

        var page = await ListAsync(client);

        Assert.Equal(["aurora", "basil", "Cedar"], page.CanonicalIds);
        Assert.Null(page.NextCursor);
    }

    // Each field's values increase from `one` to `three`, and `bare` has none. Each is a
    // draft, since only a draft leaves a field out, and a list has either drafts or
    // finished items.
    [Theory]
    [InlineData("name")]
    [InlineData("start")]
    [InlineData("end")]
    [InlineData("measure")]
    [InlineData("rank")]
    [InlineData("tier")]
    public async Task List_SortedByAField_PutsADraftsEmptyFieldAfterEveryValue_AndDescendingReversesIt(
        string field
    )
    {
        using var client = await _database.CreateJoinedClientAsync();
        await CreateAsync(client, Draft("bare"));
        await CreateAsync(client, Item("two", 2, draft: true));
        await CreateAsync(client, Item("three", 3, draft: true));
        await CreateAsync(client, Item("one", 1, draft: true));

        var ascending = await PagesAsync(client, $"draft=true&sort={field}&limit=1");
        var descending = await PagesAsync(client, $"draft=true&sort=-{field}&limit=1");

        Assert.Equal(["one", "two", "three", "bare"], ascending);
        Assert.Equal(["bare", "three", "two", "one"], descending);
    }

    [Theory]
    [InlineData("canonicalId", new[] { "a", "b", "c" })]
    [InlineData("-canonicalId", new[] { "c", "b", "a" })]
    public async Task List_SortedByCanonicalId_PagesInThatOrder(string sort, string[] expected)
    {
        using var client = await _database.CreateJoinedClientAsync();
        await CreateAsync(client, Item("c", 1));
        await CreateAsync(client, Item("a", 2));
        await CreateAsync(client, Item("b", 3));

        Assert.Equal(expected, await PagesAsync(client, $"sort={sort}&limit=1"));
    }

    [Fact]
    public async Task List_SortedByTwoFields_BreaksTheFirstsTiesByTheSecond_EachInItsDirection()
    {
        using var client = await _database.CreateJoinedClientAsync();
        await CreateAsync(client, Item("a1", 1, tier: "A", draft: true));
        await CreateAsync(client, Item("a2", 2, tier: "A", draft: true));
        await CreateAsync(client, Item("b3", 3, tier: "B", draft: true));
        await CreateAsync(client, Item("b4", 4, tier: "B", draft: true));
        await CreateAsync(client, Draft("bare"));

        Assert.Equal(
            ["a2", "a1", "b4", "b3", "bare"],
            await PagesAsync(client, "draft=true&sort=tier,-measure&limit=1")
        );
        Assert.Equal(
            ["bare", "b3", "b4", "a1", "a2"],
            await PagesAsync(client, "draft=true&sort=-tier,measure&limit=1")
        );
    }

    [Theory]
    // Drafts are left out, unless asked for.
    [InlineData("", new[] { "a", "b", "c" })]
    [InlineData("tier=B", new[] { "b" })]
    [InlineData("draft=true", new[] { "bare" })]
    [InlineData("draft=false", new[] { "a", "b", "c" })]
    // The range takes its start, and leaves out its end.
    [InlineData("startFrom=2026-01-02T00:00:00Z", new[] { "b", "c" })]
    [InlineData("startBefore=2026-01-02T00:00:00Z", new[] { "a" })]
    [InlineData("startFrom=2026-01-02T00:00:00Z&startBefore=2026-01-03T00:00:00Z", new[] { "b" })]
    // In another offset, the same moment.
    [InlineData("startFrom=2026-01-01T18:00:00-06:00", new[] { "b", "c" })]
    [InlineData("tier=A&draft=true", new string[0])]
    [InlineData("canonicalId=B&tier=B", new[] { "b" })]
    public async Task List_Filtered_FindsOnlyWhatEveryFilterMatches(string query, string[] expected)
    {
        using var client = await _database.CreateJoinedClientAsync();
        await CreateAsync(client, Item("a", 1, tier: "A"));
        await CreateAsync(client, Item("b", 2, tier: "B"));
        await CreateAsync(client, Item("c", 3, tier: "C"));
        await CreateAsync(client, Draft("bare"));

        Assert.Equal(expected, (await ListAsync(client, query)).CanonicalIds);
    }

    // As a draft's other empty fields are.
    [Fact]
    public async Task List_OfDrafts_SortedByCanonicalId_PutsAMissingOneLast_AndFirstWhenDescending()
    {
        using var client = await _database.CreateJoinedClientAsync();
        await CreateAsync(client, new { name = "Untitled", draft = true });
        await CreateAsync(client, Draft("b"));
        await CreateAsync(client, Draft("a"));

        var ascending = await NamesOrCanonicalIdsAsync(client, "draft=true&sort=canonicalId");
        var descending = await NamesOrCanonicalIdsAsync(client, "draft=true&sort=-canonicalId");

        Assert.Equal(["a", "b", "Untitled"], ascending);
        Assert.Equal(["Untitled", "b", "a"], descending);
    }

    // Since drafts hold nothing unique.
    [Fact]
    public async Task List_OfDrafts_PagesThroughThoseThatShareACanonicalId()
    {
        using var client = await _database.CreateJoinedClientAsync();
        for (var n = 1; n <= 3; n++)
        {
            await CreateAsync(client, Draft("shared"));
        }

        Assert.Equal(
            ["shared", "shared", "shared"],
            await PagesAsync(client, "draft=true&sort=canonicalId&limit=1")
        );
    }

    [Fact]
    public async Task List_OfDrafts_SortedByWhenEachWasChanged_PagesWithTheLatestFirst()
    {
        using var client = await _database.CreateJoinedClientAsync();
        await CreateAsync(client, Draft("first"));
        await CreateAsync(client, Draft("second"));
        await CreateAsync(client, Draft("third"));
        await CreateAsync(client, Item("finished", 1));

        // As if changed in the order that they're named, a day apart.
        await using (var arranging = _database.NewContext())
        {
            foreach (var (canonicalId, days) in new[] { ("first", 3), ("second", 2), ("third", 1) })
            {
                await arranging
                    .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
                    .Where(i => i.CanonicalId == canonicalId)
                    .ExecuteUpdateAsync(
                        set => set.SetProperty(i => i.UpdatedAt, TestTokens.Now.AddDays(-days)),
                        CancellationToken
                    );
            }
        }

        Assert.Equal(
            ["third", "second", "first"],
            await PagesAsync(client, "draft=true&sort=-updatedAt&limit=2")
        );
    }

    [Fact]
    public async Task List_SortedByWhenEachWasAdded_PagesWithTheLatestFirst()
    {
        using var client = await _database.CreateJoinedClientAsync();
        await CreateAsync(client, Item("first", 1));
        await CreateAsync(client, Item("second", 2));
        await CreateAsync(client, Item("third", 3));

        // As if added in the order that they're named, a day apart.
        await using (var arranging = _database.NewContext())
        {
            foreach (var (canonicalId, days) in new[] { ("first", 3), ("second", 2), ("third", 1) })
            {
                await arranging
                    .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
                    .Where(i => i.CanonicalId == canonicalId)
                    .ExecuteUpdateAsync(
                        set => set.SetProperty(i => i.CreatedAt, TestTokens.Now.AddDays(-days)),
                        CancellationToken
                    );
            }
        }

        Assert.Equal(
            ["third", "second", "first"],
            await PagesAsync(client, "sort=-createdAt&limit=2")
        );
    }

    [Fact]
    public async Task List_PagesByTheDefault_AndByALimit()
    {
        using var client = await _database.CreateJoinedClientAsync();
        for (var n = 1; n <= DefaultLimit + 1; n++)
        {
            await CreateAsync(client, Item($"item-{n:D2}", n));
        }

        var first = await ListAsync(client);
        var second = await ListAsync(client, $"cursor={first.NextCursor}");
        var all = await ListAsync(client, "limit=100");

        Assert.Equal(DefaultLimit, first.CanonicalIds.Count);
        Assert.Equal(["item-26"], second.CanonicalIds);
        Assert.Null(second.NextCursor);
        Assert.Equal(DefaultLimit + 1, all.CanonicalIds.Count);
        Assert.Null(all.NextCursor);
    }

    // Items whose sorted field ties with the cursor's, and ones before and after it, are
    // each added between two pages.
    [Theory]
    [InlineData("tier")]
    [InlineData("-tier")]
    [InlineData("name")]
    [InlineData("-canonicalId")]
    // Which the items share, as the test's clock stands still.
    [InlineData("-createdAt")]
    public async Task List_WhileItemsAreAdded_RepeatsAndSkipsNone(string sort)
    {
        using var client = await _database.CreateJoinedClientAsync();
        var original = new List<string>();
        for (var n = 1; n <= 9; n++)
        {
            original.Add($"item-{n}");
            await CreateAsync(client, Item($"item-{n}", n, tier: "ABC"[n % 3].ToString()));
        }

        var seen = new List<string>();
        string? cursor = null;
        var added = 0;
        do
        {
            var page = await ListAsync(client, $"sort={sort}&limit=2{CursorOf(cursor)}");
            seen.AddRange(page.CanonicalIds);
            cursor = page.NextCursor;
            if (added < 6)
            {
                added++;
                await CreateAsync(
                    client,
                    Item($"added-{added}", 100 + added, tier: "ABC"[added % 3].ToString())
                );
                await CreateAsync(client, Draft($"zed-{added}"));
            }
        } while (cursor is not null);

        Assert.Equal(seen.Distinct(), seen);
        Assert.Empty(original.Except(seen));
    }

    [Theory]
    [InlineData("sort=-name&limit=1")]
    [InlineData("sort=name,tier&limit=1")]
    [InlineData("sort=name&limit=1&draft=false")]
    [InlineData("sort=name&limit=1&draft=true")]
    [InlineData("sort=name&limit=1&tier=A")]
    [InlineData("sort=name&limit=1&canonicalId=a")]
    [InlineData("sort=name&limit=1&startFrom=2026-01-01T00:00:00Z")]
    [InlineData("sort=name&limit=1&startBefore=2026-02-01T00:00:00Z")]
    public async Task List_WithACursorFromAnotherSortOrFilter_IsTheCursorsError(string query)
    {
        using var client = await _database.CreateJoinedClientAsync();
        await CreateAsync(client, Item("a", 1));
        await CreateAsync(client, Item("b", 2));
        var page = await ListAsync(client, "sort=name&limit=1");
        Assert.NotNull(page.NextCursor);

        await AssertErrorAsync(client, $"{query}&cursor={page.NextCursor}", "cursor", "mismatched");
    }

    // Since the limit changes neither which items the list has, nor their order, and the
    // default sort is the same sort when named.
    [Fact]
    public async Task List_WithACursorAndAnotherLimit_GoesOn()
    {
        using var client = await _database.CreateJoinedClientAsync();
        foreach (var n in new[] { 1, 2, 3 })
        {
            await CreateAsync(client, Item($"item-{n}", n));
        }

        var first = await ListAsync(client, "limit=1");
        var rest = await ListAsync(client, $"sort=canonicalId&limit=2&cursor={first.NextCursor}");

        Assert.Equal(["item-2", "item-3"], rest.CanonicalIds);
    }

    [Theory]
    [InlineData("cursor=nonsense!", "cursor")]
    [InlineData("cursor=bm9uc2Vuc2U", "cursor")]
    [InlineData("sort=", "sort")]
    [InlineData("sort=notes", "sort")]
    // Since a list has either drafts or finished items.
    [InlineData("sort=draft", "sort")]
    [InlineData("sort=name,-name", "sort")]
    [InlineData("sort=%2Bname", "sort")]
    [InlineData("tier=D", "tier")]
    [InlineData("tier=0", "tier")]
    [InlineData("limit=0", "limit")]
    [InlineData("limit=101", "limit")]
    public async Task List_WithAMistake_IsItsParametersError(string query, string parameter)
    {
        using var client = await _database.CreateJoinedClientAsync();

        await AssertErrorAsync(client, query, parameter, "invalid");
    }

    // As when a client edits one, which the API doesn't sign. What it says is only where
    // to go on from, so each answer is a problem, rather than another team's item, or a
    // failure.
    [Theory]
    [InlineData("""["x", "0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e30"]""")]
    [InlineData("""[1, "0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e30"]""")]
    [InlineData("""[null, null]""")]
    [InlineData("""[null, "x"]""")]
    [InlineData("""[null]""")]
    [InlineData("""[]""")]
    [InlineData("""{}""")]
    [InlineData("""null""")]
    [InlineData("""["a\u0000b", "0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e30"]""")]
    public async Task List_WithACursorWhoseValuesArentItsSorts_IsTheCursorsError(string values)
    {
        using var client = await _database.CreateJoinedClientAsync();
        await CreateAsync(client, Item("a", 1));
        await CreateAsync(client, Item("b", 2));
        var sort = values.Contains("u0000", StringComparison.Ordinal) ? "name" : "start";
        var page = await ListAsync(client, $"sort={sort}&limit=1");
        Assert.NotNull(page.NextCursor);

        var edited = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(
            FromBase64Url(page.NextCursor)
        )!;
        edited["values"] = JsonSerializer.Deserialize<JsonElement>(values);
        var cursor = ToBase64Url(JsonSerializer.SerializeToUtf8Bytes(edited));

        await AssertErrorAsync(client, $"sort={sort}&limit=1&cursor={cursor}", "cursor", "invalid");
    }

    [Fact]
    public async Task List_FindsNoOtherTeamsItems()
    {
        using var ada = await _database.CreateJoinedClientAsync("ada");
        using var grace = await _database.CreateJoinedClientAsync("grace");
        await CreateAsync(ada, Item("a", 1));
        await CreateAsync(ada, Item("b", 2));
        await CreateAsync(grace, Item("c", 1));
        var adas = await ListAsync(ada, "limit=1");

        Assert.Equal(["c"], (await ListAsync(grace)).CanonicalIds);
        // Nor with another team's cursor.
        Assert.Equal(
            ["c"],
            (await ListAsync(grace, $"limit=1&cursor={adas.NextCursor}")).CanonicalIds
        );
    }

    private sealed record Page(IReadOnlyList<string> CanonicalIds, string? NextCursor);

    private static object Draft(string canonicalId) => new { canonicalId, draft = true };

    // The greater the number, the greater each field, by which it's sorted.
    private static object Item(
        string canonicalId,
        int number,
        string? tier = null,
        bool draft = false
    ) =>
        new
        {
            canonicalId,
            name = $"Name {number:D3}",
            start = new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero).AddDays(number - 1),
            end = new DateTimeOffset(2027, 1, 1, 0, 0, 0, TimeSpan.Zero).AddDays(number),
            // So that comparing them as text would order them otherwise.
            measure = $"{(number * 5) - 6}.5",
            rank = number,
            tier = tier ?? "ABC"[(number - 1) % 3].ToString(),
            draft,
        };

    private static async Task CreateAsync(HttpClient client, object item)
    {
        using var response = await client.PostAsJsonAsync(
            "/business-items",
            item,
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    private static async Task<Page> ListAsync(HttpClient client, string query = "")
    {
        using var response = await client.GetAsync($"/business-items?{query}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        return new Page(
            [
                .. page.GetProperty("items")
                    .EnumerateArray()
                    .Select(i => i.GetProperty("canonicalId").GetString()!),
            ],
            page.GetProperty("nextCursor").GetString()
        );
    }

    // Each item's canonical ID, or its name, for one without, a page at a time.
    private static async Task<List<string>> NamesOrCanonicalIdsAsync(
        HttpClient client,
        string query
    )
    {
        var seen = new List<string>();
        string? cursor = null;
        do
        {
            using var response = await client.GetAsync(
                $"/business-items?{query}&limit=1{CursorOf(cursor)}",
                CancellationToken
            );
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var page = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
            var item = page.GetProperty("items")[0];
            seen.Add(
                item.GetProperty("canonicalId").GetString() ?? item.GetProperty("name").GetString()!
            );
            cursor = page.GetProperty("nextCursor").GetString();
        } while (cursor is not null);

        return seen;
    }

    // Every item, a page after another.
    private static async Task<List<string>> PagesAsync(HttpClient client, string query)
    {
        var seen = new List<string>();
        string? cursor = null;
        do
        {
            var page = await ListAsync(client, query + CursorOf(cursor));
            seen.AddRange(page.CanonicalIds);
            cursor = page.NextCursor;
        } while (cursor is not null);

        return seen;
    }

    private static string CursorOf(string? cursor) => cursor is null ? "" : $"&cursor={cursor}";

    private static async Task AssertErrorAsync(
        HttpClient client,
        string query,
        string parameter,
        string code
    )
    {
        using var response = await client.GetAsync($"/business-items?{query}", CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal([(parameter, code)], problem.FieldErrorCodes());
    }

    private static byte[] FromBase64Url(string text) =>
        System.Buffers.Text.Base64Url.DecodeFromChars(text);

    private static string ToBase64Url(byte[] bytes) =>
        System.Buffers.Text.Base64Url.EncodeToString(bytes);
}
