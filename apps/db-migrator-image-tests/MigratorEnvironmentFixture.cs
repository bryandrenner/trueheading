namespace B2cStarter.DbMigrator.Image.Tests;

/// <summary>How a run of the DB migrator's image ended, and all that it wrote.</summary>
public sealed record MigratorRun(int ExitCode, string Output);

/// <summary>
/// Runs PostgreSQL once for a test class, as RDS does, with TLS on and a password
/// required, and runs the DB migrator's image against it, as
/// <c>nx package db-migrator</c> built it for <c>HEAD</c>, with the settings that
/// the task definition in <c>apps/db-migrator/infra/task.tf</c> sets. Each test
/// takes a product database of its own, and an identity database named for it, which
/// the migrator creates.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(MigratorEnvironmentFixture environment)
///     : IClassFixture&lt;MigratorEnvironmentFixture&gt;
/// {
///     [Fact]
///     public async Task MyTest()
///     {
///         var database = await environment.CreateDatabaseAsync(CancellationToken);
///         var result = await environment.RunMigratorAsync(database, CancellationToken);
///         // ...
///     }
/// }
/// </code>
/// </example>
public sealed class MigratorEnvironmentFixture : IAsyncLifetime
{
    // Pinned by tag and digest, as the AppHost's is, so update them together.
    private const string PostgresImage =
        "docker.io/library/postgres:18.6@sha256:bd5dfa494a5a259704365813dbfa5fa6b3e69be7348d43b547f540c730478583";

    private const string Username = "postgres";

    // Has what would break a connection string, if anything joined it into one.
    // RDS generates passwords that may too.
    private const string Password = "a;b=c d'e";

    /// <summary>The name of the role that the API connects as.</summary>
    public const string ApiRole = "b2c_starter_api";

    /// <summary>
    /// Its password, which has what would break a statement, if anything joined it into
    /// one without quoting it.
    /// </summary>
    public const string ApiRolePassword = "f;g=h i'j";

    /// <summary>The name of the role that the identity host connects as.</summary>
    public const string IdentityRole = "b2c_starter_identity";

    /// <summary>Its password, which has what would break a statement, too.</summary>
    public const string IdentityRolePassword = "p;q=r s't";

    // Long enough for a cold pull of the image on a CI runner.
    private static readonly TimeSpan StartTimeout = TimeSpan.FromMinutes(2);
    private static readonly TimeSpan PollInterval = TimeSpan.FromMilliseconds(250);

    private string? _postgresId;
    private string? _migratorImage;
    private int _databaseCount;

    private string PostgresId =>
        _postgresId ?? throw new InvalidOperationException("PostgreSQL hasn't started.");

    private string MigratorImage =>
        _migratorImage
        ?? throw new InvalidOperationException("The DB migrator's image wasn't found.");

    public async ValueTask InitializeAsync()
    {
        using var timeout = new CancellationTokenSource(StartTimeout);
        _migratorImage = await LocalImageAsync(timeout.Token);

        // The image's default trusts a connection from inside its container, which
        // is where the migrator's comes from, so nothing would check a password.
        // The certificate is one that the image ships, which `SSL Mode=Require`
        // accepts, as it does RDS's, without checking who signed it.
        _postgresId = (
            await PodmanAsync(
                [
                    "run",
                    "--detach",
                    "--env",
                    $"POSTGRES_PASSWORD={Password}",
                    "--env",
                    "POSTGRES_INITDB_ARGS=--auth-host=scram-sha-256 --auth-local=trust",
                    PostgresImage,
                    "-c",
                    "ssl=on",
                    "-c",
                    "ssl_cert_file=/etc/ssl/certs/ssl-cert-snakeoil.pem",
                    "-c",
                    "ssl_key_file=/etc/ssl/private/ssl-cert-snakeoil.key",
                ],
                timeout.Token
            )
        ).Trim();

        await WaitUntilReadyAsync(timeout.Token);
    }

    /// <summary>
    /// The identity database that goes with a product database from
    /// <see cref="CreateDatabaseAsync"/>, which the migrator creates.
    /// </summary>
    public static string IdentityDatabaseFor(string database) => $"{database}_identity";

    /// <summary>Creates an empty product database, and returns its name.</summary>
    public async Task<string> CreateDatabaseAsync(CancellationToken cancellationToken)
    {
        var name = $"test_{Interlocked.Increment(ref _databaseCount)}";
        await PodmanAsync(
            ["exec", PostgresId, "createdb", "-U", Username, name],
            cancellationToken
        );
        return name;
    }

    /// <summary>Runs SQL in the database, and returns what it printed, unaligned.</summary>
    public async Task<string> QueryAsync(
        string database,
        string sql,
        CancellationToken cancellationToken
    ) =>
        (
            await PodmanAsync(
                ["exec", PostgresId, "psql", "-U", Username, "-d", database, "-tAc", sql],
                cancellationToken
            )
        ).Trim();

    /// <summary>
    /// Runs SQL in the database as the API's role, signing in with the password, over
    /// TCP, as the API does, and returns how that went.
    /// </summary>
    internal Task<ExternalCommand.Result> QueryAsApiRoleAsync(
        string database,
        string sql,
        CancellationToken cancellationToken,
        string password = ApiRolePassword
    ) => QueryAsRoleAsync(database, ApiRole, password, sql, cancellationToken);

    /// <summary>
    /// Runs SQL in the database as the identity host's role, as
    /// <see cref="QueryAsApiRoleAsync"/> does as the API's.
    /// </summary>
    internal Task<ExternalCommand.Result> QueryAsIdentityRoleAsync(
        string database,
        string sql,
        CancellationToken cancellationToken
    ) => QueryAsRoleAsync(database, IdentityRole, IdentityRolePassword, sql, cancellationToken);

    private async Task<ExternalCommand.Result> QueryAsRoleAsync(
        string database,
        string role,
        string password,
        string sql,
        CancellationToken cancellationToken
    ) =>
        await ExternalCommand.RunAsync(
            "podman",
            [
                "exec",
                "--env",
                $"PGPASSWORD={password}",
                PostgresId,
                "psql",
                "--host",
                "127.0.0.1",
                "-U",
                role,
                "-d",
                database,
                "-v",
                "ON_ERROR_STOP=1",
                "-tAc",
                sql,
            ],
            cancellationToken
        );

    /// <summary>
    /// Runs the image to completion against the database, and returns its exit
    /// code and output.
    /// </summary>
    public async Task<MigratorRun> RunMigratorAsync(
        string database,
        CancellationToken cancellationToken,
        string password = Password,
        string apiRolePassword = ApiRolePassword
    )
    {
        // In PostgreSQL's network namespace, so that it needs no network of its own,
        // and no name resolution, which a runner may lack.
        var result = await ExternalCommand.RunAsync(
            "podman",
            [
                "run",
                "--rm",
                "--network",
                $"container:{PostgresId}",
                "--env",
                "OTEL_SERVICE_NAME=db-migrator",
                "--env",
                $"ConnectionStrings__database=Host=localhost;Port=5432;Database={database};SSL Mode=Require;GSS Encryption Mode=Disable",
                "--env",
                $"ConnectionStrings__identityDatabase=Host=localhost;Port=5432;Database={IdentityDatabaseFor(database)};SSL Mode=Require;GSS Encryption Mode=Disable",
                "--env",
                $"PGUSER={Username}",
                "--env",
                $"PGPASSWORD={password}",
                "--env",
                $"ApiDatabaseRole__Username={ApiRole}",
                "--env",
                $"ApiDatabaseRole__Password={apiRolePassword}",
                "--env",
                $"IdentityDatabaseRole__Username={IdentityRole}",
                "--env",
                $"IdentityDatabaseRole__Password={IdentityRolePassword}",
                MigratorImage,
            ],
            cancellationToken
        );

        return new MigratorRun(result.ExitCode, result.Output + result.Error);
    }

    /// <summary>
    /// Runs the image to completion with only the settings that are given, each
    /// such as <c>NAME=value</c>, and returns its exit code and output.
    /// </summary>
    public async Task<MigratorRun> RunMigratorWithSettingsAsync(
        IReadOnlyList<string> settings,
        CancellationToken cancellationToken
    )
    {
        var result = await ExternalCommand.RunAsync(
            "podman",
            [
                "run",
                "--rm",
                .. settings.SelectMany(setting => new[] { "--env", setting }),
                MigratorImage,
            ],
            cancellationToken
        );

        return new MigratorRun(result.ExitCode, result.Output + result.Error);
    }

    /// <summary>The user that the image runs as, by name or UID.</summary>
    public async Task<string> ImageUserAsync(CancellationToken cancellationToken) =>
        (
            await PodmanAsync(
                ["image", "inspect", "--format", "{{.Config.User}}", MigratorImage],
                cancellationToken
            )
        ).Trim();

    public async ValueTask DisposeAsync()
    {
        if (_postgresId is not null)
        {
            // `--volumes`, since the image declares one for its data, which would
            // otherwise outlive the container, once per run.
            await PodmanAsync(
                ["rm", "--force", "--volumes", "--ignore", _postgresId],
                CancellationToken.None
            );
        }
    }

    // Named as `nx package db-migrator` tags it.
    private static async Task<string> LocalImageAsync(CancellationToken cancellationToken)
    {
        var commit = (
            await ExternalCommand.OutputOfAsync("git", ["rev-parse", "HEAD"], cancellationToken)
        ).Trim();
        var image = $"b2c-starter-db-migrator:{commit}";

        var exists = await ExternalCommand.RunAsync(
            "podman",
            ["image", "exists", image],
            cancellationToken
        );
        if (exists.ExitCode != 0)
        {
            throw new InvalidOperationException(
                $"Podman has no image {image}. Build it with `npx nx package db-migrator`, and check that Podman is running."
            );
        }

        return image;
    }

    // Over TCP, since the image's first start also runs a temporary server, for
    // its setup, which listens only on its socket.
    private async Task WaitUntilReadyAsync(CancellationToken cancellationToken)
    {
        for (; ; )
        {
            var ready = await ExternalCommand.RunAsync(
                "podman",
                ["exec", PostgresId, "pg_isready", "--host", "127.0.0.1", "--username", Username],
                cancellationToken
            );
            if (ready.ExitCode == 0)
            {
                return;
            }

            await Task.Delay(PollInterval, cancellationToken);
        }
    }

    private static Task<string> PodmanAsync(
        IReadOnlyList<string> arguments,
        CancellationToken cancellationToken
    ) => ExternalCommand.OutputOfAsync("podman", arguments, cancellationToken);
}
