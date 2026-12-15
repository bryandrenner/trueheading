using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using B2cStarter.HostTesting;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Editing a subitem, against a real database: what's stored, each mistake answered by its
/// field, its canonical ID, which can't change, its month, which is unique within its
/// business item, and its version, which each update names, so that none overwrites a
/// newer one unknowingly, even when several are saved at once.
/// </summary>
public sealed class SubitemUpdateTests(ApiDatabaseServer server) : IAsyncLifetime
{
    private const string FirefoxOnWindows =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0";

    private readonly ApiDatabaseFixture _database = new(server);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task EachResponse_CarriesTheSubitemsVersion_AsItsETag()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));

        using var updated = await UpdateAsync(client, location, "\"1\"", Edited());
        using var got = await client.GetAsync(location, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        Assert.Equal("\"2\"", updated.Headers.ETag?.ToString());
        Assert.Equal(2, await VersionAsync(updated));
        Assert.Equal("\"2\"", got.Headers.ETag?.ToString());
    }

    [Fact]
    public async Task Update_StoresEachField_WhoChangedItWhenAndOnWhatDevice_AndAnswersIt()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));
        // As when it was added by someone else, earlier.
        var earlier = TestTokens.Now.AddDays(-1);
        await using (var arranging = _database.NewContext())
        {
            await arranging
                .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
                .ExecuteUpdateAsync(
                    set =>
                        set.SetProperty(s => s.CreatedAt, earlier)
                            .SetProperty(s => s.UpdatedAt, earlier),
                    CancellationToken
                );
        }

        client.DefaultRequestHeaders.UserAgent.ParseAdd(FirefoxOnWindows);
        using var updated = await UpdateAsync(client, location, "\"1\"", Edited());

        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        var stored = await StoredAsync(location);
        Assert.Equal(
            ("march-delivery", "Late delivery", new DateOnly(2027, 4, 1)),
            (stored.CanonicalId, stored.Name, stored.Month)
        );
        Assert.False(stored.IsDraft);
        Assert.Equal(2, stored.Version);
        Assert.Equal(earlier, stored.CreatedAt);
        Assert.Null(stored.CreatedDevice);
        Assert.Equal(TestTokens.Now, stored.UpdatedAt);
        Assert.Equal(stored.CreatedBy, stored.UpdatedBy);
        Assert.Equal("Windows · Firefox", stored.UpdatedDevice);
        using var got = await client.GetAsync(location, CancellationToken);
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
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));
        (await UpdateAsync(client, location, "\"1\"", Edited()))
            .EnsureSuccessStatusCode()
            .Dispose();

        using var response = await UpdateAsync(client, location, ifMatch, Edited(name: "Stale"));

        Assert.Equal(HttpStatusCode.PreconditionFailed, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("preconditionFailed", problem.GetProperty("code").GetString());
        var stored = await StoredAsync(location);
        Assert.Equal(("Late delivery", 2), (stored.Name, stored.Version));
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
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));

        using var response = await UpdateAsync(client, location, ifMatch, Edited());

        Assert.Equal(HttpStatusCode.PreconditionRequired, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("preconditionRequired", problem.GetProperty("code").GetString());
        var stored = await StoredAsync(location);
        Assert.Equal(("March delivery", 1), (stored.Name, stored.Version));
    }

    // The database decides, so no two saves at once both overwrite one version.
    [Fact]
    public async Task Update_ConcurrentSavesOfOneVersion_SaveOnlyOne()
    {
        const int saves = 8;
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));

        var responses = await Task.WhenAll(
            Enumerable
                .Range(1, saves)
                .Select(n =>
                    UpdateAsync(
                        client,
                        location,
                        "\"1\"",
                        Edited(name: $"Save {n}", month: $"2028-{n:00}")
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
    public async Task Update_WithAMistakeInEachField_IsAnErrorOfEach_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));

        using var response = await UpdateAsync(
            client,
            location,
            "\"1\"",
            new { name = "", month = "2027-13" }
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal([("month", "invalid"), ("name", "required")], problem.FieldErrorCodes());
        Assert.Equal(1, (await StoredAsync(location)).Version);
    }

    [Fact]
    public async Task Update_ToAnotherSubitemsMonth_IsTheMonthsError_WhileItsOwnIsFine()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var location = await CreateAsync(client, businessItemId);
        await CreateAsync(client, businessItemId, "april-delivery", "2027-04");

        using var refused = await UpdateAsync(client, location, "\"1\"", Edited(month: "2027-04"));
        using var kept = await UpdateAsync(client, location, "\"1\"", Edited(month: "2027-03"));

        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        var problem = await refused.ReadProblemAsync(CancellationToken);
        Assert.Equal([("month", "taken")], problem.FieldErrorCodes());
        Assert.Equal(HttpStatusCode.OK, kept.StatusCode);
    }

    [Fact]
    public async Task Update_ToAMonthThatAnotherBusinessItemsSubitemHas_IsFine()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));
        var otherBusinessItemId = await CreateBusinessItemAsync(client, "widget-2", rank: 4);
        await CreateAsync(client, otherBusinessItemId, "april-delivery", "2027-04");

        using var response = await UpdateAsync(client, location, "\"1\"", Edited(month: "2027-04"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // The unique index decides, when two subitems' saves take one month at once.
    [Fact]
    public async Task Update_ConcurrentSavesOfOneMonth_SaveOnlyOne_AndRefuseTheRestByTheField()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var locations = new List<Uri>();
        for (var n = 1; n <= 8; n++)
        {
            locations.Add(
                await CreateAsync(client, businessItemId, $"delivery-{n}", $"2027-{n:00}")
            );
        }

        var responses = await Task.WhenAll(
            locations.Select(location =>
                UpdateAsync(client, location, "\"1\"", Edited(month: "2029-12"))
            )
        );

        try
        {
            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
            foreach (var refused in responses.Where(r => r.StatusCode != HttpStatusCode.OK))
            {
                Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
                var problem = await refused.ReadProblemAsync(CancellationToken);
                Assert.Equal([("month", "taken")], problem.FieldErrorCodes());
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

    // Since its canonical ID can't be changed, a client may leave it out, or give it as it
    // is.
    [Theory]
    [InlineData(null)]
    [InlineData("march-delivery")]
    [InlineData(" march-delivery ")]
    public async Task Update_WithItsCanonicalIdOrNone_KeepsIt(string? canonicalId)
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));

        using var response = await UpdateAsync(
            client,
            location,
            "\"1\"",
            Edited(canonicalId: canonicalId)
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var stored = await StoredAsync(location);
        Assert.Equal(("march-delivery", "Late delivery"), (stored.CanonicalId, stored.Name));
    }

    // With every other field's error, so that each shows at once.
    [Fact]
    public async Task Update_WithAnotherCanonicalId_IsAnUnchangeableError_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));

        using var alone = await UpdateAsync(
            client,
            location,
            "\"1\"",
            Edited(canonicalId: "april-delivery")
        );
        using var withOthers = await UpdateAsync(
            client,
            location,
            "\"1\"",
            new { canonicalId = "april-delivery", name = "" }
        );

        var problem = await alone.ReadProblemAsync(CancellationToken);
        Assert.Equal([("canonicalId", "unchangeable")], problem.FieldErrorCodes());
        problem = await withOthers.ReadProblemAsync(CancellationToken);
        Assert.Equal(
            [("canonicalId", "unchangeable"), ("month", "required"), ("name", "required")],
            problem.FieldErrorCodes()
        );
        var stored = await StoredAsync(location);
        Assert.Equal(("march-delivery", 1), (stored.CanonicalId, stored.Version));
    }

    [Fact]
    public async Task Update_UnderAnotherBusinessItem_IsNotFound_ChangingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var location = await CreateAsync(client, await CreateBusinessItemAsync(client));
        var otherBusinessItemId = await CreateBusinessItemAsync(client, "widget-2", rank: 4);
        var id = location.OriginalString.Split('/')[^1];

        using var response = await UpdateAsync(
            client,
            new Uri($"/business-items/{otherBusinessItemId}/subitems/{id}", UriKind.Relative),
            "\"1\"",
            Edited()
        );

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal(1, (await StoredAsync(location)).Version);
    }

    // Not `403`, which would say that it exists, nor `428`.
    [Theory]
    [InlineData("\"1\"")]
    [InlineData(null)]
    public async Task Update_AnotherTeamsSubitem_IsNotFound_ChangingNothing(string? ifMatch)
    {
        using var ada = await _database.CreateJoinedClientAsync("ada");
        using var grace = await _database.CreateJoinedClientAsync("grace");
        var location = await CreateAsync(ada, await CreateBusinessItemAsync(ada));

        using var response = await UpdateAsync(grace, location, ifMatch, Edited());

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("notFound", problem.GetProperty("code").GetString());
        Assert.Equal(1, (await StoredAsync(location)).Version);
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

    // The subitem's location, which ends in its ID.
    private static async Task<Uri> CreateAsync(
        HttpClient client,
        Guid businessItemId,
        string canonicalId = "march-delivery",
        string month = "2027-03"
    )
    {
        using var response = await client.PostAsJsonAsync(
            $"/business-items/{businessItemId}/subitems",
            new
            {
                canonicalId,
                name = "March delivery",
                month,
            },
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return response.Headers.Location!;
    }

    // Every field, with the canonical ID as given, or none, which the subitem keeps.
    private static object Edited(
        string name = "Late delivery",
        string month = "2027-04",
        string? canonicalId = null
    ) =>
        new
        {
            canonicalId,
            name,
            month,
        };

    private static async Task<HttpResponseMessage> UpdateAsync(
        HttpClient client,
        Uri location,
        string? ifMatch,
        object subitem
    )
    {
        using var request = new HttpRequestMessage(HttpMethod.Put, location)
        {
            Content = JsonContent.Create(subitem),
        };
        if (ifMatch is not null)
        {
            // As it is, whether or not it's an entity tag.
            request.Headers.TryAddWithoutValidation("If-Match", ifMatch);
        }

        return await client.SendAsync(request, CancellationToken);
    }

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

    private static async Task<int> VersionAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("version")
            .GetInt32();
}
