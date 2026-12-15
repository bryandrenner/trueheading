using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using B2cStarter.HostTesting;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// The subitems of a business item in the trash, against a real database: they're kept as
/// they are, and listed, but none can be added, changed, trashed, or restored, even by a
/// write that races the business item's trashing, until the business item is restored,
/// which brings them all back as they were.
/// </summary>
public sealed class SubitemsOfATrashedBusinessItemTests(ApiDatabaseServer server) : IAsyncLifetime
{
    private readonly ApiDatabaseFixture _database = new(server);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task ListAndGet_AnswerThemAsTheyWere()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItem = await CreateBusinessItemAsync(client);
        var subitems = await CreateSubitemsAsync(client, businessItem);

        await TrashBusinessItemAsync(client, businessItem);

        Assert.Equal(["finished"], await CanonicalIdsAsync(client, businessItem, ""));
        Assert.Equal(["draft"], await CanonicalIdsAsync(client, businessItem, "draft=true"));
        Assert.Equal(["trashed"], await CanonicalIdsAsync(client, businessItem, "trashed=true"));
        foreach (var location in subitems.All)
        {
            using var got = await client.GetAsync(location, CancellationToken);
            Assert.Equal(HttpStatusCode.OK, got.StatusCode);
        }
        Assert.Equal(CreatedVersions, await StoredVersionsAsync(subitems));
    }

    [Fact]
    public async Task Create_GetsABusinessItemInTrashProblem_AddingNothing()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItem = await CreateBusinessItemAsync(client);
        await TrashBusinessItemAsync(client, businessItem);

        using var response = await PostSubitemAsync(client, businessItem, "april", "2027-04");

        await AssertBusinessItemInTrashAsync(response);
        await using var context = _database.NewContext();
        Assert.False(
            await context
                .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
                .AnyAsync(s => s.BusinessItemId == businessItem.Id, CancellationToken)
        );
    }

    // Before what's wrong with the request, since nothing it says could be written.
    [Fact]
    public async Task Create_ThatIsInvalid_GetsABusinessItemInTrashProblem()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItem = await CreateBusinessItemAsync(client);
        await TrashBusinessItemAsync(client, businessItem);

        using var response = await PostSubitemAsync(client, businessItem, "april", "April");

        await AssertBusinessItemInTrashAsync(response);
    }

    // Whichever subitem each names, and whether it's in the subitem trash, since its
    // business item's trash comes first.
    [Theory]
    [InlineData(Write.Update, "finished")]
    [InlineData(Write.Update, "draft")]
    [InlineData(Write.Delete, "finished")]
    [InlineData(Write.Delete, "trashed")]
    [InlineData(Write.Restore, "trashed")]
    [InlineData(Write.Restore, "finished")]
    [InlineData(Write.RestoreAsDraft, "trashed")]
    public async Task AWriteOfOne_GetsABusinessItemInTrashProblem_ChangingNothing(
        Write write,
        string which
    )
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItem = await CreateBusinessItemAsync(client);
        var subitems = await CreateSubitemsAsync(client, businessItem);
        await TrashBusinessItemAsync(client, businessItem);

        using var response = await SendAsync(client, write, subitems.Named(which));

        await AssertBusinessItemInTrashAsync(response);
        Assert.Equal(CreatedVersions, await StoredVersionsAsync(subitems));
    }

    [Fact]
    public async Task AWrite_UnderAnotherTeamsTrashedBusinessItem_IsNotFound()
    {
        using var ada = await _database.CreateJoinedClientAsync("ada");
        using var grace = await _database.CreateJoinedClientAsync("grace");
        var businessItem = await CreateBusinessItemAsync(ada);
        var subitems = await CreateSubitemsAsync(ada, businessItem);
        await TrashBusinessItemAsync(ada, businessItem);

        using var created = await PostSubitemAsync(grace, businessItem, "april", "2027-04");
        using var deleted = await SendAsync(grace, Write.Delete, subitems.Finished);

        Assert.Equal(HttpStatusCode.NotFound, created.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, deleted.StatusCode);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task RestoringTheBusinessItem_AsItWasOrAsADraft_BringsThemBackAsTheyWere(
        bool asDraft
    )
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItem = await CreateBusinessItemAsync(client);
        var subitems = await CreateSubitemsAsync(client, businessItem);
        await TrashBusinessItemAsync(client, businessItem);

        using var restored = await SendBusinessItemAsync(
            client,
            HttpMethod.Post,
            asDraft
                ? $"{businessItem.Location}/restore?asDraft=true"
                : $"{businessItem.Location}/restore",
            "\"2\""
        );

        Assert.Equal(HttpStatusCode.OK, restored.StatusCode);
        Assert.Equal(["finished"], await CanonicalIdsAsync(client, businessItem, ""));
        Assert.Equal(["draft"], await CanonicalIdsAsync(client, businessItem, "draft=true"));
        Assert.Equal(["trashed"], await CanonicalIdsAsync(client, businessItem, "trashed=true"));
        Assert.Equal(CreatedVersions, await StoredVersionsAsync(subitems));
        // And they can be changed again.
        using var deleted = await SendAsync(client, Write.Delete, subitems.Finished);
        Assert.Equal(HttpStatusCode.OK, deleted.StatusCode);
    }

    // The business item's lock decides: a write that read it outside the trash, before
    // another request trashed it, would otherwise write under it once it's in the trash.
    // Here the trashing holds the business item's row, uncommitted, until the write waits
    // for it, so that the write can only have read it after it's in the trash.
    [Theory]
    [InlineData(Write.Create)]
    [InlineData(Write.Update)]
    [InlineData(Write.Delete)]
    [InlineData(Write.Restore)]
    public async Task AWrite_WhileTheBusinessItemIsBeingTrashed_WaitsForIt_ThenGetsABusinessItemInTrashProblem(
        Write write
    )
    {
        using var client = await _database.CreateJoinedClientAsync();
        var businessItem = await CreateBusinessItemAsync(client);
        var subitems = await CreateSubitemsAsync(client, businessItem);

        await using var trashing = _database.NewContext();
        await using var transaction = await trashing.Database.BeginTransactionAsync(
            CancellationToken
        );
        await trashing
            .BusinessItems.IgnoreQueryFilters([Tenancy.TeamFilter])
            .Where(i => i.Id == businessItem.Id)
            .ExecuteUpdateAsync(
                set => set.SetProperty(i => i.DeletedAt, TestTokens.Now),
                CancellationToken
            );
        var trashingProcess = await BackendProcessIdAsync(trashing);

        var writing =
            write == Write.Create
                ? PostSubitemAsync(client, businessItem, "april", "2027-04")
                : SendAsync(
                    client,
                    write,
                    write == Write.Restore ? subitems.Trashed : subitems.Finished
                );
        await WaitUntilBlockedByAsync(trashingProcess, writing);
        await transaction.CommitAsync(CancellationToken);
        using var response = await writing;

        await AssertBusinessItemInTrashAsync(response);
        Assert.Equal(CreatedVersions, await StoredVersionsAsync(subitems));
    }

    /// <summary>A write of a subitem, by its operation.</summary>
    public enum Write
    {
        Create,
        Update,
        Delete,
        Restore,
        RestoreAsDraft,
    }

    private sealed record BusinessItemAt(Guid Id, Uri Location);

    // Each of `Subitems.All`'s versions, as `CreateSubitemsAsync` leaves them.
    private static readonly IReadOnlyList<int> CreatedVersions = [1, 1, 2];

    // A business item's subitems: a finished one, a draft, and one in its subitem trash.
    private sealed record Subitems(Uri Finished, Uri Draft, Uri Trashed)
    {
        public IReadOnlyList<Uri> All => [Finished, Draft, Trashed];

        public Uri Named(string which) =>
            which switch
            {
                "finished" => Finished,
                "draft" => Draft,
                "trashed" => Trashed,
                _ => throw new ArgumentOutOfRangeException(nameof(which), which, null),
            };
    }

    private static async Task<BusinessItemAt> CreateBusinessItemAsync(HttpClient client)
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
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var id = (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("id")
            .GetGuid();
        return new BusinessItemAt(id, response.Headers.Location!);
    }

    private static async Task<Subitems> CreateSubitemsAsync(
        HttpClient client,
        BusinessItemAt businessItem
    )
    {
        var finished = await CreateSubitemAsync(client, businessItem, "finished", "2027-03");
        var draft = await CreateSubitemAsync(client, businessItem, "draft", "2027-03", draft: true);
        var trashed = await CreateSubitemAsync(client, businessItem, "trashed", "2027-04");
        using var deleted = await SendAsync(client, Write.Delete, trashed);
        Assert.Equal(HttpStatusCode.OK, deleted.StatusCode);
        return new Subitems(finished, draft, trashed);
    }

    // Its location, which ends in its ID.
    private static async Task<Uri> CreateSubitemAsync(
        HttpClient client,
        BusinessItemAt businessItem,
        string canonicalId,
        string month,
        bool draft = false
    )
    {
        using var response = await PostSubitemAsync(
            client,
            businessItem,
            canonicalId,
            month,
            draft
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return response.Headers.Location!;
    }

    private static Task<HttpResponseMessage> PostSubitemAsync(
        HttpClient client,
        BusinessItemAt businessItem,
        string canonicalId,
        string month,
        bool draft = false
    ) =>
        client.PostAsJsonAsync(
            $"/business-items/{businessItem.Id}/subitems",
            new
            {
                canonicalId,
                name = "Delivery",
                month,
                draft,
            },
            CancellationToken
        );

    // As its first version, so that it's the second in the trash.
    private static async Task TrashBusinessItemAsync(HttpClient client, BusinessItemAt businessItem)
    {
        using var response = await SendBusinessItemAsync(
            client,
            HttpMethod.Delete,
            businessItem.Location.OriginalString,
            "\"1\""
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static async Task<HttpResponseMessage> SendBusinessItemAsync(
        HttpClient client,
        HttpMethod method,
        string location,
        string ifMatch
    )
    {
        using var request = new HttpRequestMessage(method, location);
        request.Headers.TryAddWithoutValidation("If-Match", ifMatch);
        return await client.SendAsync(request, CancellationToken);
    }

    // The write of the subitem, naming the version that it was created as.
    private static async Task<HttpResponseMessage> SendAsync(
        HttpClient client,
        Write write,
        Uri location
    )
    {
        using var request = write switch
        {
            Write.Update => new HttpRequestMessage(HttpMethod.Put, location)
            {
                Content = JsonContent.Create(new { name = "Edited", draft = true }),
            },
            Write.Delete => new HttpRequestMessage(HttpMethod.Delete, location),
            Write.Restore => new HttpRequestMessage(HttpMethod.Post, $"{location}/restore"),
            Write.RestoreAsDraft => new HttpRequestMessage(
                HttpMethod.Post,
                $"{location}/restore?asDraft=true"
            ),
            _ => throw new ArgumentOutOfRangeException(nameof(write), write, null),
        };
        // The version it has, for whichever write, as `CreateSubitemsAsync` left it.
        var version = write is Write.Restore or Write.RestoreAsDraft ? "\"2\"" : "\"1\"";
        request.Headers.TryAddWithoutValidation("If-Match", version);
        return await client.SendAsync(request, CancellationToken);
    }

    private static async Task AssertBusinessItemInTrashAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("businessItemInTrash", problem.GetProperty("code").GetString());
    }

    private static async Task<IReadOnlyList<string?>> CanonicalIdsAsync(
        HttpClient client,
        BusinessItemAt businessItem,
        string query
    )
    {
        using var response = await client.GetAsync(
            $"/business-items/{businessItem.Id}/subitems?{query}",
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        return
        [
            .. page.GetProperty("items")
                .EnumerateArray()
                .Select(s => s.GetProperty("canonicalId").GetString()),
        ];
    }

    // Each subitem's stored version, in the order that `Subitems.All` lists them.
    private async Task<IReadOnlyList<int>> StoredVersionsAsync(Subitems subitems)
    {
        await using var context = _database.NewContext();
        var versions = new List<int>();
        foreach (var location in subitems.All)
        {
            var id = Guid.Parse(location.OriginalString.Split('/')[^1]);
            versions.Add(
                await context
                    .Subitems.IgnoreQueryFilters([Tenancy.TeamFilter])
                    .Where(s => s.Id == id)
                    .Select(s => s.Version)
                    .SingleAsync(CancellationToken)
            );
        }

        return versions;
    }

    private static Task<int> BackendProcessIdAsync(ProductDbContext context) =>
        context
            .Database.SqlQuery<int>($"SELECT pg_backend_pid() AS \"Value\"")
            .SingleAsync(CancellationToken);

    // Until the database says that the process blocks another, which is the write, since
    // nothing else uses the test's database. From a connection of its own, since a
    // transaction sees `pg_stat_activity` as it first read it.
    private async Task WaitUntilBlockedByAsync(int process, Task<HttpResponseMessage> writing)
    {
        await using var watching = _database.NewContext();
        while (
            !await watching
                .Database.SqlQuery<bool>(
                    $"SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE {process} = ANY (pg_blocking_pids(pid))) AS \"Value\""
                )
                .SingleAsync(CancellationToken)
        )
        {
            Assert.False(writing.IsCompleted, "The write didn't wait for the business item.");
            await Task.Delay(TimeSpan.FromMilliseconds(20), CancellationToken);
        }
    }
}
