using System.Net;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// The API's health checks, against a real database. A rollout waits on
/// <c>/health</c>, so it catches an API that can't reach its data, while
/// <c>/alive</c> says only whether the process itself is well.
/// </summary>
public sealed class DatabaseHealthTests(ApiDatabaseServer server) : IAsyncLifetime
{
    private readonly ApiDatabaseFixture _database = new(server);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public ValueTask InitializeAsync() => _database.InitializeAsync();

    public ValueTask DisposeAsync() => _database.DisposeAsync();

    [Fact]
    public async Task Health_WithTheDatabaseReachable_ReportsHealthy()
    {
        using var client = _database.CreateClient();

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    [Fact]
    public async Task Health_AfterTheDatabaseStops_ReportsUnhealthy_WhileAliveStaysHealthy()
    {
        // On a server of its own, since stopping the shared one would fail the other tests.
        await using var ownServer = new ApiDatabaseServer();
        await ownServer.InitializeAsync();
        await using var database = new ApiDatabaseFixture(ownServer);
        await database.InitializeAsync();
        using var client = database.CreateClient();
        await ownServer.StopAsync();

        using var health = await client.GetAsync("/health", CancellationToken);
        using var alive = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, health.StatusCode);
        Assert.Equal("Unhealthy", await health.Content.ReadAsStringAsync(CancellationToken));
        Assert.Equal(HttpStatusCode.OK, alive.StatusCode);
    }
}
