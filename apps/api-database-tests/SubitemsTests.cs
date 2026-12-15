using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using B2cStarter.HostTesting;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Adding a subitem to a BusinessItem, and finding it again, against a real database: what's
/// stored, each mistake answered by its field, uniqueness within its business item, which
/// the database enforces under concurrent saves, each team's subitems kept from every other
/// team, and a business item's subitems deleted with its row.
/// </summary>
public sealed class SubitemsTests(ApiDatabaseServer server) : IAsyncLifetime
{
    private const string SafariOnAMac =
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";

    private readonly ApiDatabaseFixture _database = new(server);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task Create_StoresTheSubitem_WhoWroteItWhenAndOnWhatDevice_AndAnswersIt()
    {
        using var client = await _database.CreateJoinedClientAsync();
        client.DefaultRequestHeaders.UserAgent.ParseAdd(SafariOnAMac);
        var businessItemId = await CreateBusinessItemAsync(client);

        using var response = await CreateAsync(client, businessItemId, March());

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal("\"1\"", response.Headers.ETag?.Tag);
        var created = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        var id = created.GetProperty("id").GetGuid();
        Assert.Equal(
            $"/business-items/{businessItemId}/subitems/{id}",
            response.Headers.Location?.OriginalString
        );
        Assert.Equal(businessItemId, created.GetProperty("businessItemId").GetGuid());
        Assert.Equal("march-delivery", created.GetProperty("canonicalId").GetString());
        Assert.Equal("March delivery", created.GetProperty("name").GetString());
        Assert.Equal("2027-03", created.GetProperty("month").GetString());
        Assert.Equal(1, created.GetProperty("version").GetInt32());
        Assert.Equal("Mac · Safari", created.GetProperty("createdDevice").GetString());
        Assert.Equal("Mac · Safari", created.GetProperty("updatedDevice").GetString());

        await using var context = _database.NewContext();
        var stored = await context
            .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(CancellationToken);
        var user = await context.Users.SingleAsync(CancellationToken);
        var businessItem = await context
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(CancellationToken);
        Assert.Equal(id, stored.Id);
        Assert.Equal((businessItem.TeamId, businessItemId), (stored.TeamId, stored.BusinessItemId));
        Assert.Equal(new DateOnly(2027, 3, 1), stored.Month);
        Assert.False(stored.IsDraft);
        Assert.Null(stored.DeletedAt);
        Assert.Equal(1, stored.Version);
        Assert.Equal(
            (user.Id, TestTokens.Now, "Mac · Safari"),
            (stored.CreatedBy, stored.CreatedAt, stored.CreatedDevice)
        );
        Assert.Equal(
            (user.Id, TestTokens.Now, "Mac · Safari"),
            (stored.UpdatedBy, stored.UpdatedAt, stored.UpdatedDevice)
        );
    }

    [Fact]
    public async Task Get_AtItsLocation_AnswersWhatCreatingAnswered_WithItsVersion()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        using var created = await CreateAsync(client, businessItemId, March());

        using var response = await client.GetAsync(created.Headers.Location, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("\"1\"", response.Headers.ETag?.Tag);
        Assert.Equal(
            await created.Content.ReadAsStringAsync(CancellationToken),
            await response.Content.ReadAsStringAsync(CancellationToken)
        );
    }

    // At another business item's path, it isn't that business item's subitem.
    [Fact]
    public async Task Get_UnderAnotherBusinessItem_IsNotFound()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var otherId = await CreateBusinessItemAsync(client, "gadget-1", rank: 4);
        var id = await CreateSubitemAsync(client, businessItemId, March());

        using var response = await client.GetAsync(
            $"/business-items/{otherId}/subitems/{id}",
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task List_ByCanonicalId_FindsTheSubitem_IgnoringCase()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var id = await CreateSubitemAsync(client, businessItemId, March());

        var found = await ListAsync(client, businessItemId, "MARCH-DELIVERY");
        var none = await ListAsync(client, businessItemId, "april-delivery");

        Assert.Equal([id], found);
        Assert.Empty(none);
    }

    [Fact]
    public async Task List_HasOnlyTheBusinessItemsSubitems_ByMonth()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var otherId = await CreateBusinessItemAsync(client, "gadget-1", rank: 4);
        var may = await CreateSubitemAsync(client, businessItemId, March("may", "2027-05"));
        var january = await CreateSubitemAsync(client, businessItemId, March("january", "2027-01"));
        await CreateSubitemAsync(client, otherId, March());
        var march = await CreateSubitemAsync(client, businessItemId, March());

        Assert.Equal([january, march, may], await ListAsync(client, businessItemId));
    }

    [Fact]
    public async Task List_OfABusinessItemThatIsntThere_IsNotFound()
    {
        using var client = await _database.CreateJoinedClientAsync();

        using var response = await client.GetAsync(
            $"/business-items/{Guid.CreateVersion7()}/subitems",
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // As when the client's own check is bypassed.
    [Fact]
    public async Task Create_WithAMistakeInEachField_GetsAValidationProblem_WithEachFieldsErrorAndCode()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);

        using var response = await CreateAsync(
            client,
            businessItemId,
            new
            {
                canonicalId = "-march",
                name = "March\ndelivery",
                month = "2027-13",
            }
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("badRequest", problem.GetProperty("code").GetString());
        Assert.Equal(
            [("canonicalId", "invalid"), ("month", "invalid"), ("name", "invalid")],
            problem.FieldErrorCodes()
        );
        Assert.False(await AnySubitemAsync());
    }

    [Fact]
    public async Task Create_WithNothing_RequiresEachField()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);

        using var response = await CreateAsync(client, businessItemId, new { });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal(
            [("canonicalId", "required"), ("month", "required"), ("name", "required")],
            problem.FieldErrorCodes()
        );
    }

    [Fact]
    public async Task Create_WithACanonicalIdAndAMonthThatAreTaken_IsAnErrorOfEach()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        await CreateSubitemAsync(client, businessItemId, March());

        using var response = await CreateAsync(
            client,
            businessItemId,
            March("MARCH-DELIVERY", "2027-03", "Another delivery")
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal([("canonicalId", "taken"), ("month", "taken")], problem.FieldErrorCodes());
        await using var context = _database.NewContext();
        var stored = await context
            .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(CancellationToken);
        Assert.Equal("March delivery", stored.Name);
    }

    [Fact]
    public async Task Create_ACanonicalIdAndAMonthThatAnotherBusinessItemsSubitemHas_IsFine()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var otherId = await CreateBusinessItemAsync(client, "gadget-1", rank: 4);
        await CreateSubitemAsync(client, businessItemId, March());

        using var response = await CreateAsync(client, otherId, March());

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
    }

    // The database's unique indexes decide, so no two saves at once both take one.
    [Theory]
    [InlineData("month")]
    [InlineData("canonicalId")]
    public async Task Create_ConcurrentSavesOfOneValue_SaveOnlyOne_AndRefuseTheRestByTheField(
        string field
    )
    {
        const int saves = 8;
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);

        var responses = await Task.WhenAll(
            Enumerable
                .Range(1, saves)
                .Select(n =>
                    CreateAsync(
                        client,
                        businessItemId,
                        field == "month"
                            ? March($"delivery-{n}", "2027-03")
                            : March("delivery", $"2027-{n:D2}")
                    )
                )
        );

        try
        {
            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Created);
            foreach (var refused in responses.Where(r => r.StatusCode != HttpStatusCode.Created))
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

    // So that no write, even one that skips `SubitemContent`, can store a second date in a
    // month, which its unique index wouldn't see.
    [Fact]
    public async Task TheDatabase_RefusesAMonthThatIsntItsFirstDay()
    {
        using var client = await _database.CreateJoinedClientAsync();
        await CreateSubitemAsync(client, await CreateBusinessItemAsync(client), March());
        await using var context = _database.NewContext();
        var stored = await context
            .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(CancellationToken);

        stored.Month = new DateOnly(2027, 3, 2);
        var refused = await Assert.ThrowsAsync<DbUpdateException>(() =>
            context.SaveChangesAsync(CancellationToken)
        );

        Assert.Contains(
            "ck_subitems_month",
            refused.InnerException?.Message,
            StringComparison.Ordinal
        );
    }

    [Fact]
    public async Task TheDatabase_RefusesASubitemThatIsntADraft_WithoutARequiredField()
    {
        using var client = await _database.CreateJoinedClientAsync();
        await CreateSubitemAsync(client, await CreateBusinessItemAsync(client), March());
        await using var context = _database.NewContext();
        var stored = await context
            .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(CancellationToken);

        stored.Month = null;
        var refused = await Assert.ThrowsAsync<DbUpdateException>(() =>
            context.SaveChangesAsync(CancellationToken)
        );

        Assert.Contains(
            "ck_subitems_complete",
            refused.InnerException?.Message,
            StringComparison.Ordinal
        );
    }

    // So that a subitem can't be in another team than its business item's, whatever writes it.
    [Fact]
    public async Task TheDatabase_RefusesASubitemInAnotherTeamThanItsBusinessItems()
    {
        using var ada = await _database.CreateJoinedClientAsync("ada");
        using var grace = await _database.CreateJoinedClientAsync("grace");
        var adasItemId = await CreateBusinessItemAsync(ada);
        await CreateBusinessItemAsync(grace);
        await using var context = _database.NewContext();
        var gracesItem = await context
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(i => i.Id != adasItemId, CancellationToken);
        var adasItem = await context
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleAsync(i => i.Id == adasItemId, CancellationToken);

        context.Subitems.Add(
            new Subitem
            {
                Id = Guid.CreateVersion7(),
                TeamId = gracesItem.TeamId,
                BusinessItemId = adasItem.Id,
                CanonicalId = "march-delivery",
                IsDraft = false,
                Name = "March delivery",
                Month = new DateOnly(2027, 3, 1),
                CreatedAt = TestTokens.Now,
                CreatedBy = adasItem.CreatedBy,
                UpdatedAt = TestTokens.Now,
                UpdatedBy = adasItem.CreatedBy,
            }
        );
        var refused = await Assert.ThrowsAsync<DbUpdateException>(() =>
            context.SaveChangesAsync(CancellationToken)
        );

        Assert.Contains(
            "fk_subitems_business_items_team_id_business_item_id",
            refused.InnerException?.Message,
            StringComparison.Ordinal
        );
    }

    // Until the worker purges the trash, which will delete a business item's row.
    [Fact]
    public async Task DeletingABusinessItemsRow_DeletesItsSubitems_ButNoOthers()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItemId = await CreateBusinessItemAsync(client);
        var otherId = await CreateBusinessItemAsync(client, "gadget-1", rank: 4);
        await CreateSubitemAsync(client, businessItemId, March());
        await CreateSubitemAsync(client, businessItemId, March("april", "2027-04"));
        var kept = await CreateSubitemAsync(client, otherId, March());
        await using var context = _database.NewContext();

        await context
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .Where(i => i.Id == businessItemId)
            .ExecuteDeleteAsync(CancellationToken);

        Assert.Equal(
            [kept],
            await context
                .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
                .Select(s => s.Id)
                .ToListAsync(CancellationToken)
        );
    }

    // Not `403`, which would say that they exist.
    [Fact]
    public async Task AnotherTeamsSubitem_IsNotFound_ByItsIdOrItsCanonicalId_NorCanBeAdded()
    {
        using var ada = await _database.CreateJoinedClientAsync("ada");
        using var grace = await _database.CreateJoinedClientAsync("grace");
        var businessItemId = await CreateBusinessItemAsync(ada);
        using var created = await CreateAsync(ada, businessItemId, March());

        using var got = await grace.GetAsync(created.Headers.Location, CancellationToken);
        using var listed = await grace.GetAsync(
            $"/business-items/{businessItemId}/subitems?canonicalId=march-delivery",
            CancellationToken
        );
        using var added = await CreateAsync(grace, businessItemId, March("april", "2027-04"));

        foreach (var response in new[] { got, listed, added })
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            var problem = await response.ReadProblemAsync(CancellationToken);
            Assert.Equal("notFound", problem.GetProperty("code").GetString());
        }

        await using var context = _database.NewContext();
        Assert.Equal(
            1,
            await context
                .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
                .CountAsync(CancellationToken)
        );
    }

    [Fact]
    public async Task Create_BeforeJoining_GetsAJoinRequiredProblem()
    {
        using var client = _database.CreateSignedInClient();

        using var response = await CreateAsync(client, Guid.CreateVersion7(), March());

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("joinRequired", problem.GetProperty("code").GetString());
    }

    private static object March(
        string canonicalId = "march-delivery",
        string month = "2027-03",
        string name = "March delivery"
    ) =>
        new
        {
            canonicalId,
            name,
            month,
        };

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

    private static async Task<Guid> CreateSubitemAsync(
        HttpClient client,
        Guid businessItemId,
        object subitem
    )
    {
        using var response = await CreateAsync(client, businessItemId, subitem);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("id")
            .GetGuid();
    }

    private static async Task<List<Guid>> ListAsync(
        HttpClient client,
        Guid businessItemId,
        string? canonicalId = null
    )
    {
        var query = canonicalId is null ? "" : $"?canonicalId={Uri.EscapeDataString(canonicalId)}";
        using var response = await client.GetAsync(
            $"/business-items/{businessItemId}/subitems{query}",
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        return
        [
            .. page.GetProperty("items")
                .EnumerateArray()
                .Select(s => s.GetProperty("id").GetGuid()),
        ];
    }

    private async Task<bool> AnySubitemAsync()
    {
        await using var context = _database.NewContext();
        return await context
            .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .AnyAsync(CancellationToken);
    }
}
