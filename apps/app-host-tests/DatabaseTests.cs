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

    // Aspire's timestamps can put the API's start just before the migrator's stop,
    // within the same second, even when its own log shows them in order. So this
    // allows a second, which still fails an API that doesn't wait, since the
    // migrator runs for much longer than that.
    private static readonly TimeSpan TimeStampTolerance = TimeSpan.FromSeconds(1);

    [Fact]
    public async Task Api_StartsOnlyOnceTheMigratorHasFinished()
    {
        var migrator = await appHost.WaitUntilFinishedAsync("db-migrator", CancellationToken);

        var api = await appHost.WaitUntilHealthyAsync("api", CancellationToken);

        Assert.True(
            api.StartTimeStamp >= migrator.StopTimeStamp - TimeStampTolerance,
            $"The API started at {api.StartTimeStamp:O}, and the migrator stopped at {migrator.StopTimeStamp:O}."
        );
    }
}
