using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Editing a BusinessItem, against a real database: what's stored, each mistake answered
/// by its field, and its version, which each response carries, and each update names, so
/// that none overwrites a newer one unknowingly, even when several are saved at once.
/// </summary>
public sealed class BusinessItemUpdateTests : IAsyncLifetime
{
    private const string FirefoxOnWindows =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0";

    private readonly ApiDatabaseFixture _database = new();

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
        Assert.Equal("preconditionFailed", await ProblemCodeAsync(response));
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
        Assert.Equal("preconditionRequired", await ProblemCodeAsync(response));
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

        Assert.Equal(
            [
                ("end", "beforeStart"),
                ("measure", "invalid"),
                ("name", "required"),
                ("rank", "invalid"),
                ("tier", "invalid"),
            ],
            await FieldErrorsAsync(response)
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

        Assert.Equal([("rank", "taken")], await FieldErrorsAsync(refused));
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
                Assert.Equal([("rank", "taken")], await FieldErrorsAsync(refused));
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
            Edited()
        );

        Assert.Equal(HttpStatusCode.OK, drafted.StatusCode);
        Assert.Equal(
            [
                ("end", "required"),
                ("measure", "required"),
                ("rank", "required"),
                ("start", "required"),
                ("tier", "required"),
            ],
            await FieldErrorsAsync(refused)
        );
        Assert.Equal(HttpStatusCode.OK, completed.StatusCode);
        Assert.False((await StoredAsync()).IsDraft);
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
        Assert.Equal("notFound", await ProblemCodeAsync(response));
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

    private static object Edited(string name = "Edited widget", int rank = 9) =>
        new
        {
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

    private static async Task<int> VersionAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("version")
            .GetInt32();

    private static async Task<string?> ProblemCodeAsync(HttpResponseMessage response)
    {
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        return problem.GetProperty("code").GetString();
    }

    private static async Task<List<(string Field, string Code)>> FieldErrorsAsync(
        HttpResponseMessage response
    )
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        return
        [
            .. problem
                .GetProperty("errorCodes")
                .EnumerateObject()
                .Select(f => (f.Name, Assert.Single(f.Value.EnumerateArray()).GetString()!))
                .OrderBy(f => f.Name),
        ];
    }
}
