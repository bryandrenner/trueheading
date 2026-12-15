using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.HostTesting;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Listing a business item's subitems a page at a time, against a real database: by month,
/// either way, with a cursor that neither repeats nor skips a subitem while others are
/// added, and that no other business item's list, sort, or filter takes.
/// </summary>
public sealed class SubitemListTests(ApiDatabaseServer server) : IAsyncLifetime
{
    private const int DefaultLimit = 25;

    private readonly ApiDatabaseFixture _database = new(server);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task List_PagesByTheDefault_AndByALimit()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        for (var n = 1; n <= DefaultLimit + 1; n++)
        {
            await CreateAsync(client, businessItemId, n);
        }

        var first = await ListAsync(client, businessItemId);
        var second = await ListAsync(client, businessItemId, $"cursor={first.NextCursor}");
        var all = await ListAsync(client, businessItemId, "limit=100");

        Assert.Equal(DefaultLimit, first.CanonicalIds.Count);
        Assert.Equal("month-01", first.CanonicalIds[0]);
        Assert.Equal(["month-26"], second.CanonicalIds);
        Assert.Null(second.NextCursor);
        Assert.Equal(DefaultLimit + 1, all.CanonicalIds.Count);
        Assert.Null(all.NextCursor);
    }

    [Theory]
    [InlineData("month", new[] { "month-01", "month-02", "month-03" })]
    [InlineData("-month", new[] { "month-03", "month-02", "month-01" })]
    public async Task List_SortedByMonth_PagesInThatOrder(string sort, string[] expected)
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        foreach (var n in new[] { 2, 3, 1 })
        {
            await CreateAsync(client, businessItemId, n);
        }

        Assert.Equal(expected, await PagesAsync(client, businessItemId, $"sort={sort}"));
    }

    // Subitems whose months are before and after the cursor's are each added between two
    // pages, as are another business item's, in this one's months.
    [Theory]
    [InlineData("month")]
    [InlineData("-month")]
    public async Task List_WhileSubitemsAreAdded_RepeatsAndSkipsNone(string sort)
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var otherId = await CreateBusinessItemAsync(client, "gadget-1", rank: 4);
        var original = new List<string>();
        for (var n = 10; n <= 18; n++)
        {
            original.Add(CanonicalIdOf(n));
            await CreateAsync(client, businessItemId, n);
        }

        var seen = new List<string>();
        string? cursor = null;
        var added = 0;
        do
        {
            var page = await ListAsync(
                client,
                businessItemId,
                $"sort={sort}&limit=2{CursorOf(cursor)}"
            );
            seen.AddRange(page.CanonicalIds);
            cursor = page.NextCursor;
            if (added < 4)
            {
                added++;
                await CreateAsync(client, businessItemId, added);
                await CreateAsync(client, businessItemId, 30 + added);
                await CreateAsync(client, otherId, 10 + added);
            }
        } while (cursor is not null);

        Assert.Equal(seen.Distinct(), seen);
        Assert.Empty(original.Except(seen));
    }

    [Theory]
    [InlineData("sort=-month&limit=1")]
    [InlineData("limit=1&canonicalId=month-01")]
    public async Task List_WithACursorFromAnotherSortOrFilter_IsTheCursorsError(string query)
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        await CreateAsync(client, businessItemId, 1);
        await CreateAsync(client, businessItemId, 2);
        var page = await ListAsync(client, businessItemId, "limit=1");
        Assert.NotNull(page.NextCursor);

        await AssertErrorAsync(
            client,
            businessItemId,
            $"{query}&cursor={page.NextCursor}",
            "cursor",
            "mismatched"
        );
    }

    [Fact]
    public async Task List_WithACursorFromAnotherBusinessItemsList_IsTheCursorsError()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var otherId = await CreateBusinessItemAsync(client, "gadget-1", rank: 4);
        await CreateAsync(client, otherId, 1);
        await CreateAsync(client, otherId, 2);
        var others = await ListAsync(client, otherId, "limit=1");
        Assert.NotNull(others.NextCursor);

        await AssertErrorAsync(
            client,
            businessItemId,
            $"limit=1&cursor={others.NextCursor}",
            "cursor",
            "mismatched"
        );
    }

    // Since the limit changes neither which subitems the list has, nor their order, and
    // the default sort is the same sort when named.
    [Fact]
    public async Task List_WithACursorAndAnotherLimit_GoesOn()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        foreach (var n in new[] { 1, 2, 3 })
        {
            await CreateAsync(client, businessItemId, n);
        }

        var first = await ListAsync(client, businessItemId, "limit=1");
        var rest = await ListAsync(
            client,
            businessItemId,
            $"sort=month&limit=2&cursor={first.NextCursor}"
        );

        Assert.Equal(["month-02", "month-03"], rest.CanonicalIds);
    }

    [Theory]
    [InlineData("cursor=nonsense!", "cursor")]
    [InlineData("cursor=bm9uc2Vuc2U", "cursor")]
    [InlineData("sort=", "sort")]
    [InlineData("sort=name", "sort")]
    [InlineData("sort=month,-month", "sort")]
    [InlineData("limit=0", "limit")]
    [InlineData("limit=101", "limit")]
    public async Task List_WithAMistake_IsItsParametersError(string query, string parameter)
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);

        await AssertErrorAsync(client, businessItemId, query, parameter, "invalid");
    }

    // As when a client edits one, which the API doesn't sign. What it says is only where
    // to go on from, so each answer is a problem, rather than a failure.
    [Theory]
    [InlineData("""["x", "0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e30"]""")]
    [InlineData("""["2027-03-01"]""")]
    [InlineData("""["2027-03-01", "x"]""")]
    [InlineData("""[]""")]
    [InlineData("""{}""")]
    public async Task List_WithACursorWhoseValuesArentItsSorts_IsTheCursorsError(string values)
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        await CreateAsync(client, businessItemId, 1);
        await CreateAsync(client, businessItemId, 2);
        var page = await ListAsync(client, businessItemId, "limit=1");
        Assert.NotNull(page.NextCursor);

        var edited = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(
            FromBase64Url(page.NextCursor)
        )!;
        edited["values"] = JsonSerializer.Deserialize<JsonElement>(values);
        var cursor = ToBase64Url(JsonSerializer.SerializeToUtf8Bytes(edited));

        await AssertErrorAsync(
            client,
            businessItemId,
            $"limit=1&cursor={cursor}",
            "cursor",
            "invalid"
        );
    }

    private sealed record Page(IReadOnlyList<string> CanonicalIds, string? NextCursor);

    // The greater the number, the later its month, from January 2027.
    private static string CanonicalIdOf(int number) => $"month-{number:D2}";

    private static async Task CreateAsync(HttpClient client, Guid businessItemId, int number)
    {
        var month = new DateOnly(2027, 1, 1).AddMonths(number - 1);
        using var response = await client.PostAsJsonAsync(
            $"/business-items/{businessItemId}/subitems",
            new
            {
                canonicalId = CanonicalIdOf(number),
                name = $"Subitem {number}",
                month = month.ToString("yyyy-MM", CultureInfo.InvariantCulture),
            },
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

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

    private static async Task<Page> ListAsync(
        HttpClient client,
        Guid businessItemId,
        string query = ""
    )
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
                    .Select(s => s.GetProperty("canonicalId").GetString()!),
            ],
            page.GetProperty("nextCursor").GetString()
        );
    }

    // Every subitem, a page after another.
    private static async Task<List<string>> PagesAsync(
        HttpClient client,
        Guid businessItemId,
        string query
    )
    {
        var seen = new List<string>();
        string? cursor = null;
        do
        {
            var page = await ListAsync(
                client,
                businessItemId,
                $"{query}&limit=1{CursorOf(cursor)}"
            );
            seen.AddRange(page.CanonicalIds);
            cursor = page.NextCursor;
        } while (cursor is not null);

        return seen;
    }

    private static string CursorOf(string? cursor) => cursor is null ? "" : $"&cursor={cursor}";

    private static async Task AssertErrorAsync(
        HttpClient client,
        Guid businessItemId,
        string query,
        string parameter,
        string code
    )
    {
        using var response = await client.GetAsync(
            $"/business-items/{businessItemId}/subitems?{query}",
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal([(parameter, code)], problem.FieldErrorCodes());
    }

    private static byte[] FromBase64Url(string text) =>
        System.Buffers.Text.Base64Url.DecodeFromChars(text);

    private static string ToBase64Url(byte[] bytes) =>
        System.Buffers.Text.Base64Url.EncodeToString(bytes);
}
