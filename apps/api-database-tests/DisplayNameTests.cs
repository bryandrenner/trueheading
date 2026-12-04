using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Changing the caller's display name, against a real database: what it stores, that it
/// keeps joining's rules, that any role may change only its own, and that the last save
/// wins.
/// </summary>
public sealed class DisplayNameTests : IAsyncLifetime
{
    private const string DisplayNamePath = "/internal/me/display-name";

    private readonly ApiDatabaseFixture _database = new();

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task Change_StoresTheNameTrimmedAndNormalized_AndAnswersTheCaller()
    {
        using var client = await _database.CreateJoinedClientAsync();

        // `é` as `e` and a combining acute accent, which is stored precomposed.
        using var response = await PutDisplayNameAsync(client, "  Rene\u0301e Lovelace ");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var caller = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal("Ren\u00e9e Lovelace", caller.GetProperty("displayName").GetString());
        Assert.Equal(TestTokens.Subject, caller.GetProperty("subject").GetString());
        Assert.Equal("owner", caller.GetProperty("team").GetProperty("role").GetString());
        Assert.Equal("Ren\u00e9e Lovelace", await StoredDisplayNameAsync(TestTokens.Subject));
        var me = await GetJsonAsync(client, "/internal/me");
        Assert.Equal("Ren\u00e9e Lovelace", me.GetProperty("displayName").GetString());
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("Ada\nLovelace")]
    [InlineData(null)]
    public async Task Change_ToANameThatJoiningRefuses_IsRefusedByItsField_AndChangesNothing(
        string? displayName
    )
    {
        using var client = await _database.CreateJoinedClientAsync();

        using var response = await PutDisplayNameAsync(client, displayName);

        await AssertRefusedAsync(response);
        Assert.Equal(TestTokens.Subject, await StoredDisplayNameAsync(TestTokens.Subject));
    }

    [Fact]
    public async Task Change_ToANameThatsTooLong_IsRefusedByItsField()
    {
        using var client = await _database.CreateJoinedClientAsync();

        using var response = await PutDisplayNameAsync(
            client,
            new string('a', User.DisplayNameMaxLength + 1)
        );

        await AssertRefusedAsync(response);
    }

    [Fact]
    public async Task Change_ToANameOfTheMostCharacters_IsStored()
    {
        using var client = await _database.CreateJoinedClientAsync();
        var longest = new string('a', User.DisplayNameMaxLength);

        using var response = await PutDisplayNameAsync(client, longest);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(longest, await StoredDisplayNameAsync(TestTokens.Subject));
    }

    // Changing a name changes the user, not the team's data, so even a viewer may.
    [Theory]
    [InlineData(TeamRole.Owner)]
    [InlineData(TeamRole.Member)]
    [InlineData(TeamRole.Viewer)]
    public async Task Change_ByEachRole_ChangesTheirOwnName(TeamRole role)
    {
        using var client = await _database.CreateJoinedClientAsync();
        await SetRoleAsync(TestTokens.Subject, role);

        using var response = await PutDisplayNameAsync(client, "Countess");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Countess", await StoredDisplayNameAsync(TestTokens.Subject));
    }

    // `users` has no row-level security, so the operation's filter by the caller's user
    // alone keeps them to their own row.
    [Fact]
    public async Task Change_ByOneUser_LeavesAnotherUsersNameAlone()
    {
        using var ada = await _database.CreateJoinedClientAsync();
        using var grace = await _database.CreateJoinedClientAsync(subject: "grace");

        (await PutDisplayNameAsync(ada, "Countess")).EnsureSuccessStatusCode();

        Assert.Equal("Countess", await StoredDisplayNameAsync(TestTokens.Subject));
        Assert.Equal("grace", await StoredDisplayNameAsync("grace"));
        var gracesMe = await GetJsonAsync(grace, "/internal/me");
        Assert.Equal("grace", gracesMe.GetProperty("displayName").GetString());
    }

    // Only its user changes their name, so a stale tab can replace only their own, which
    // they see at once. It takes no `If-Match`, and has no conflict.
    [Fact]
    public async Task Change_FromTwoTabs_KeepsTheLastSave()
    {
        using var firstTab = await _database.CreateJoinedClientAsync();
        using var secondTab = _database.CreateSignedInClient();

        (await PutDisplayNameAsync(firstTab, "Ada")).EnsureSuccessStatusCode();
        (await PutDisplayNameAsync(secondTab, "Countess")).EnsureSuccessStatusCode();

        Assert.Equal("Countess", await StoredDisplayNameAsync(TestTokens.Subject));
    }

    [Fact]
    public async Task Change_BeforeJoining_GetsAJoinRequiredProblem()
    {
        using var client = _database.CreateSignedInClient();

        using var response = await PutDisplayNameAsync(client, "Ada");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal("joinRequired", problem.GetProperty("code").GetString());
        await using var context = _database.NewContext();
        Assert.Equal(0, await context.Users.CountAsync(CancellationToken));
    }

    private static Task<HttpResponseMessage> PutDisplayNameAsync(
        HttpClient client,
        string? displayName
    ) => client.PutAsJsonAsync(DisplayNamePath, new { displayName }, CancellationToken);

    private static async Task<JsonElement> GetJsonAsync(HttpClient client, string path)
    {
        using var response = await client.GetAsync(path, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
    }

    private static async Task AssertRefusedAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal("badRequest", problem.GetProperty("code").GetString());
        Assert.Equal(
            ["Enter a name of 1 to 100 characters, on one line."],
            problem
                .GetProperty("errors")
                .GetProperty("displayName")
                .EnumerateArray()
                .Select(message => message.GetString())
        );
        Assert.Equal(
            ["invalid"],
            problem
                .GetProperty("errorCodes")
                .GetProperty("displayName")
                .EnumerateArray()
                .Select(code => code.GetString())
        );
    }

    private async Task<string> StoredDisplayNameAsync(string subject)
    {
        await using var context = _database.NewContext();
        return await context
            .Users.Where(u => u.Subject == subject)
            .Select(u => u.DisplayName)
            .SingleAsync(CancellationToken);
    }

    private async Task SetRoleAsync(string subject, TeamRole role)
    {
        await using var context = _database.NewContext();
        await context
            .Memberships.IgnoreQueryFilters([Tenancy.TeamFilter])
            .Where(m => m.User!.Subject == subject)
            .ExecuteUpdateAsync(set => set.SetProperty(m => m.Role, role), CancellationToken);
    }
}
