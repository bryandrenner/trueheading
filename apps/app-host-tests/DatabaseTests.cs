namespace B2cStarter.AppHost.Tests;

/// <summary>
/// The database, as the AppHost starts it and migrates it before the hosts that
/// use it. The DB migrator's image tests cover what the migrations do.
/// </summary>
public sealed class DatabaseTests(AppHostFixture appHost) : IClassFixture<AppHostFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Migrator_Succeeds()
    {
        var migrator = await appHost.WaitUntilFinishedAsync("db-migrator", CancellationToken);

        Assert.Equal(0, migrator.ExitCode);
    }

    [Fact]
    public async Task Api_StartsOnlyOnceTheMigratorHasFinished()
    {
        var migrator = await appHost.WaitUntilFinishedAsync("db-migrator", CancellationToken);

        var api = await appHost.WaitUntilHealthyAsync("api", CancellationToken);

        Assert.True(
            api.StartTimeStamp >= migrator.StopTimeStamp,
            $"The API started at {api.StartTimeStamp}, and the migrator stopped at {migrator.StopTimeStamp}."
        );
    }
}
