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

    // Row-level security doesn't apply to a superuser, a table's owner, or a role that
    // bypasses it, so the API's role must be none of them.
    [Fact]
    public async Task ApiRole_CanSignIn_AndSkipsNoRowLevelSecurity()
    {
        var database = await environment.CreateDatabaseAsync(CancellationToken);

        var result = await environment.RunMigratorAsync(database, CancellationToken);

        Assert.True(result.ExitCode == 0, result.Output);
        var signedIn = await environment.QueryAsApiRoleAsync(
            database,
            """
            SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb,
                pg_has_role(current_user, tableowner, 'USAGE')
            FROM pg_roles, pg_tables
            WHERE rolname = current_user AND tablename = 'data_protection_keys'
            """,
            CancellationToken
        );
        Assert.True(signedIn.ExitCode == 0, signedIn.Error);
        Assert.Equal("f|f|f|f|f", signedIn.Output.Trim());
    }

    [Fact]
    public async Task ApiRole_CanUseTheTables()
    {
        var database = await environment.CreateDatabaseAsync(CancellationToken);
        await environment.RunMigratorAsync(database, CancellationToken);

        var result = await environment.QueryAsApiRoleAsync(
            database,
            """
            INSERT INTO data_protection_keys (friendly_name, xml) VALUES ('key', '<key />');
            UPDATE data_protection_keys SET xml = '<updated />';
            DELETE FROM data_protection_keys;
            """,
            CancellationToken
        );

        Assert.True(result.ExitCode == 0, result.Error);
    }

    // So that a migration needs no grant of its own for the API to use its table.
    [Fact]
    public async Task ApiRole_CanUseATableThatALaterMigrationAdds()
    {
        var database = await environment.CreateDatabaseAsync(CancellationToken);
        await environment.RunMigratorAsync(database, CancellationToken);
        await environment.QueryAsync(
            database,
            "CREATE TABLE later (id integer)",
            CancellationToken
        );

        var result = await environment.QueryAsApiRoleAsync(
            database,
            "INSERT INTO later VALUES (1)",
            CancellationToken
        );

        Assert.True(result.ExitCode == 0, result.Error);
    }

    [Theory]
    [InlineData("CREATE TABLE mine (id integer)", "permission denied for schema")]
    [InlineData("DROP TABLE data_protection_keys", "must be owner")]
    [InlineData("ALTER TABLE data_protection_keys ENABLE ROW LEVEL SECURITY", "must be owner")]
    [InlineData("""SELECT * FROM "__EFMigrationsHistory" """, "permission denied for table")]
    public async Task ApiRole_CannotChangeTheSchema_OrSeeItsHistory(string sql, string refusal)
    {
        var database = await environment.CreateDatabaseAsync(CancellationToken);
        await environment.RunMigratorAsync(database, CancellationToken);

        var result = await environment.QueryAsApiRoleAsync(database, sql, CancellationToken);

        Assert.NotEqual(0, result.ExitCode);
        Assert.Contains(refusal, result.Error);
    }

    // So that a new password in the secret reaches the role with the next rollout.
    [Fact]
    public async Task SecondRun_GivesTheApiRoleItsNewPassword()
    {
        const string newPassword = "k;l=m n'o";
        var database = await environment.CreateDatabaseAsync(CancellationToken);
        await environment.RunMigratorAsync(database, CancellationToken);

        var result = await environment.RunMigratorAsync(
            database,
            CancellationToken,
            apiRolePassword: newPassword
        );

        Assert.True(result.ExitCode == 0, result.Output);
        var withNew = await environment.QueryAsApiRoleAsync(
            database,
            "SELECT 1",
            CancellationToken,
            password: newPassword
        );
        Assert.True(withNew.ExitCode == 0, withNew.Error);
        var withOld = await environment.QueryAsApiRoleAsync(
            database,
            "SELECT 1",
            CancellationToken
        );
        Assert.NotEqual(0, withOld.ExitCode);
        Assert.Contains("password authentication failed", withOld.Error);
    }

    [Fact]
    public async Task Output_HasNoApiRolePassword()
    {
        var database = await environment.CreateDatabaseAsync(CancellationToken);

        var result = await environment.RunMigratorAsync(database, CancellationToken);

        Assert.DoesNotContain(MigratorEnvironmentFixture.ApiRolePassword, result.Output);
    }

    [Theory]
    [InlineData("ApiDatabaseRole__Password=secret", "ApiDatabaseRole__Username")]
    [InlineData("ApiDatabaseRole__Username=someone", "ApiDatabaseRole__Password")]
    public async Task MissingApiRoleSetting_ExitsNonzero_NamingIt(string given, string missing)
    {
        var result = await environment.RunMigratorWithSettingsAsync(
            ["OTEL_SERVICE_NAME=db-migrator", "ConnectionStrings__database=Host=localhost", given],
            CancellationToken
        );

        Assert.NotEqual(0, result.ExitCode);
        Assert.Contains(missing, result.Output);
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
