namespace B2cStarter.DbMigrator.Image.Tests;

/// <summary>
/// The DB migrator's image, run as the deploy workflow's one-off task runs it. The
/// workflow goes on to roll out the deployables only if it exits with zero.
/// </summary>
public sealed class DbMigratorImageTests(MigratorEnvironmentFixture environment)
    : IClassFixture<MigratorEnvironmentFixture>
{
    private const string AppliedMigrations = """
        SELECT count(*) FROM "__EFMigrationsHistory"
        """;

    private const string DataProtectionKeyTable = """
        SELECT to_regclass('public.data_protection_keys')
        """;

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task EmptyDatabase_GetsTheDataProtectionKeyTable()
    {
        var database = await environment.CreateDatabaseAsync(CancellationToken);

        var result = await environment.RunMigratorAsync(database, CancellationToken);

        Assert.True(result.ExitCode == 0, result.Output);
        Assert.Equal(
            "data_protection_keys",
            await environment.QueryAsync(database, DataProtectionKeyTable, CancellationToken)
        );
    }

    [Fact]
    public async Task SecondRun_AppliesNothing()
    {
        var database = await environment.CreateDatabaseAsync(CancellationToken);
        await environment.RunMigratorAsync(database, CancellationToken);
        var appliedBefore = await environment.QueryAsync(
            database,
            AppliedMigrations,
            CancellationToken
        );

        var result = await environment.RunMigratorAsync(database, CancellationToken);

        Assert.True(result.ExitCode == 0, result.Output);
        Assert.Contains("No migrations were applied", result.Output);
        Assert.Equal(
            appliedBefore,
            await environment.QueryAsync(database, AppliedMigrations, CancellationToken)
        );
    }

    // A table already in the way makes the first migration fail, as a real one might.
    [Fact]
    public async Task FailingMigration_ExitsNonzero_AndRecordsNothing()
    {
        var database = await environment.CreateDatabaseAsync(CancellationToken);
        await environment.QueryAsync(
            database,
            "CREATE TABLE data_protection_keys (id integer)",
            CancellationToken
        );

        var result = await environment.RunMigratorAsync(database, CancellationToken);

        Assert.NotEqual(0, result.ExitCode);
        Assert.Equal(
            "0",
            await environment.QueryAsync(database, AppliedMigrations, CancellationToken)
        );
    }

    // So that the tests above show it takes its credentials from `PGPASSWORD`,
    // since the task definition gets them from a secret.
    [Fact]
    public async Task WrongPassword_ExitsNonzero()
    {
        var database = await environment.CreateDatabaseAsync(CancellationToken);

        var result = await environment.RunMigratorAsync(
            database,
            CancellationToken,
            password: "wrong"
        );

        Assert.NotEqual(0, result.ExitCode);
        Assert.Contains("password authentication failed", result.Output);
    }

    [Fact]
    public async Task MissingConnectionString_ExitsNonzero_NamingTheSetting()
    {
        var result = await environment.RunMigratorWithSettingsAsync(
            ["OTEL_SERVICE_NAME=db-migrator"],
            CancellationToken
        );

        Assert.NotEqual(0, result.ExitCode);
        Assert.Contains("ConnectionStrings__database", result.Output);
    }

    [Fact]
    public async Task MissingServiceName_ExitsNonzero_NamingTheSetting()
    {
        var result = await environment.RunMigratorWithSettingsAsync(
            ["ConnectionStrings__database=Host=localhost"],
            CancellationToken
        );

        Assert.NotEqual(0, result.ExitCode);
        Assert.Contains("OTEL_SERVICE_NAME", result.Output);
    }

    [Fact]
    public async Task Image_RunsAsANonRootUser()
    {
        var user = await environment.ImageUserAsync(CancellationToken);

        Assert.NotEmpty(user);
        Assert.False(user is "root" or "0", $"The image runs as {user}.");
    }

    // Chiseled images have no libgssapi, and Npgsql looks for it unless told not to,
    // which prints a misleading error to the task's log.
    [Fact]
    public async Task Output_HasNoErrorAboutGss()
    {
        var database = await environment.CreateDatabaseAsync(CancellationToken);

        var result = await environment.RunMigratorAsync(database, CancellationToken);

        Assert.DoesNotContain("libgssapi", result.Output);
    }
}
