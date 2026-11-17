using Aspire.Hosting.ApplicationModel;

namespace B2cStarter.AppHost.Tests;

/// <summary>
/// The database, as the AppHost starts it, migrates it, and seeds it, before the hosts
/// that use it. The DB migrator's image tests cover what the migrations do, and the DB
/// seeder's database tests what the seeds do.
/// </summary>
public sealed class DatabaseTests(AppHostFixture appHost) : IClassFixture<AppHostFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("db-migrator")]
    [InlineData("db-seeder")]
    public async Task Program_Succeeds(string program)
    {
        var finished = await appHost.WaitUntilFinishedAsync(program, CancellationToken);

        Assert.Equal(0, finished.ExitCode);
    }

    [Fact]
    public async Task Seeder_StartsOnlyOnceTheMigratorHasFinished()
    {
        var migrator = await appHost.WaitUntilFinishedAsync("db-migrator", CancellationToken);

        var seeder = await appHost.WaitUntilFinishedAsync("db-seeder", CancellationToken);

        AssertStartedAfter("db-seeder", seeder.StartTimeStamp, "db-migrator", migrator);
    }

    [Theory]
    [InlineData("api", "db-migrator")]
    [InlineData("api", "db-seeder")]
    [InlineData("identity", "db-migrator")]
    [InlineData("identity", "db-seeder")]
    public async Task Host_StartsOnlyOnceTheProgramHasFinished(string host, string program)
    {
        var finished = await appHost.WaitUntilFinishedAsync(program, CancellationToken);

        var started = await appHost.WaitUntilHealthyAsync(host, CancellationToken);

        AssertStartedAfter(host, started.StartTimeStamp, program, finished);
    }

    // Aspire's timestamps can put a resource's start just before another's stop, within
    // the same second, even when its own log shows them in order. So this allows a
    // second, which still fails one that doesn't wait, since each program runs for
    // longer than that.
    private static readonly TimeSpan TimeStampTolerance = TimeSpan.FromSeconds(1);

    private static void AssertStartedAfter(
        string resource,
        DateTime? startTimeStamp,
        string program,
        CustomResourceSnapshot finished
    ) =>
        Assert.True(
            startTimeStamp >= finished.StopTimeStamp - TimeStampTolerance,
            $"{resource} started at {startTimeStamp:O}, and {program} stopped at {finished.StopTimeStamp:O}."
        );
}
