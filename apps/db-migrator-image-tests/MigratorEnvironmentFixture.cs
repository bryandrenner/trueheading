using B2cStarter.AppHost;
using B2cStarter.ImageTesting;
using DotNet.Testcontainers.Containers;
using Testcontainers.PostgreSql;

namespace B2cStarter.DbMigrator.Image.Tests;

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

    // For PostgreSQL to start, or the migrator to finish. Long enough for a cold pull of
    // PostgreSQL's image on a CI runner.
    private static readonly TimeSpan Timeout = TimeSpan.FromMinutes(2);

    // The image's default trusts a connection from inside its container, which is where
    // the migrator's comes from, so nothing would check a password. The certificate is
    // one that the image ships, which `SSL Mode=Require` accepts, as it does RDS's,
    // without checking who signed it.
    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder(PinnedImages.Postgres)
        .WithCreateParameterModifier(DeployableImage.PublishOnLoopback)
        .WithUsername(Username)
        .WithPassword(Password)
        .WithEnvironment("POSTGRES_INITDB_ARGS", "--auth-host=scram-sha-256 --auth-local=trust")
        .WithCommand("-c", "ssl=on")
        .WithCommand("-c", "ssl_cert_file=/etc/ssl/certs/ssl-cert-snakeoil.pem")
        .WithCommand("-c", "ssl_key_file=/etc/ssl/private/ssl-cert-snakeoil.key")
        .Build();

    private int _databaseCount;

    public async ValueTask InitializeAsync() =>
        await _postgres.StartOrExplainAsync(Timeout, TestContext.Current.CancellationToken);

    /// <summary>
    /// The identity database that goes with a product database from
    /// <see cref="CreateDatabaseAsync"/>, which the migrator creates.
    /// </summary>
    public static string IdentityDatabaseFor(string database) => $"{database}_identity";

    /// <summary>Creates an empty product database, and returns its name.</summary>
    public async Task<string> CreateDatabaseAsync(CancellationToken cancellationToken)
    {
        var name = $"test_{Interlocked.Increment(ref _databaseCount)}";
        await _postgres
            .ExecAsync(["createdb", "-U", Username, name], cancellationToken)
            .ThrowOnFailure();
        return name;
    }

    /// <summary>Runs SQL in the database, and returns what it printed, unaligned.</summary>
    public async Task<string> QueryAsync(
        string database,
        string sql,
        CancellationToken cancellationToken
    )
    {
        var result = await _postgres
            .ExecAsync(["psql", "-U", Username, "-d", database, "-tAc", sql], cancellationToken)
            .ThrowOnFailure();
        return result.Stdout.Trim();
    }

    /// <summary>
    /// Runs SQL in the database as the API's role, signing in with the password, over
    /// TCP, as the API does, and returns how that went.
    /// </summary>
    public Task<ExecResult> QueryAsApiRoleAsync(
        string database,
        string sql,
        CancellationToken cancellationToken,
        string password = ApiRolePassword
    ) => QueryAsRoleAsync(database, ApiRole, password, sql, cancellationToken);

    /// <summary>
    /// Runs SQL in the database as the identity host's role, as
    /// <see cref="QueryAsApiRoleAsync"/> does as the API's.
    /// </summary>
    public Task<ExecResult> QueryAsIdentityRoleAsync(
        string database,
        string sql,
        CancellationToken cancellationToken
    ) => QueryAsRoleAsync(database, IdentityRole, IdentityRolePassword, sql, cancellationToken);

    // Testcontainers sets no environment variables for a command, so `env` does.
    private Task<ExecResult> QueryAsRoleAsync(
        string database,
        string role,
        string password,
        string sql,
        CancellationToken cancellationToken
    ) =>
        _postgres.ExecAsync(
            [
                "env",
                $"PGPASSWORD={password}",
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
    public Task<ImageRun> RunMigratorAsync(
        string database,
        CancellationToken cancellationToken,
        string password = Password,
        string apiRolePassword = ApiRolePassword
    ) =>
        // In PostgreSQL's network namespace, so that it needs no network of its own,
        // and no name resolution, which a runner may lack.
        DeployableImage
            .NewContainer("db-migrator")
            .WithCreateParameterModifier(parameters =>
                parameters.HostConfig!.NetworkMode = $"container:{_postgres.Id}"
            )
            .WithEnvironment("OTEL_SERVICE_NAME", "db-migrator")
            .WithEnvironment("ConnectionStrings__database", ConnectionStringTo(database))
            .WithEnvironment(
                "ConnectionStrings__identityDatabase",
                ConnectionStringTo(IdentityDatabaseFor(database))
            )
            .WithEnvironment("PGUSER", Username)
            .WithEnvironment("PGPASSWORD", password)
            .WithEnvironment("ApiDatabaseRole__Username", ApiRole)
            .WithEnvironment("ApiDatabaseRole__Password", apiRolePassword)
            .WithEnvironment("IdentityDatabaseRole__Username", IdentityRole)
            .WithEnvironment("IdentityDatabaseRole__Password", IdentityRolePassword)
            .RunToExitAsync(Timeout, cancellationToken);

    /// <summary>
    /// Runs the image to completion with only the settings that are given, and returns its
    /// exit code and output.
    /// </summary>
    public static Task<ImageRun> RunMigratorWithSettingsAsync(
        IEnumerable<KeyValuePair<string, string>> settings,
        CancellationToken cancellationToken
    ) =>
        DeployableImage
            .NewContainer("db-migrator")
            .WithEnvironment(new Dictionary<string, string>(settings))
            .RunToExitAsync(Timeout, cancellationToken);

    /// <summary>The user that the image runs as, by name or UID.</summary>
    public static Task<string> ImageUserAsync(CancellationToken cancellationToken) =>
        DeployableImage.ImageUserAsync("db-migrator", cancellationToken);

    public ValueTask DisposeAsync() => _postgres.DisposeAsync();

    private static string ConnectionStringTo(string database) =>
        $"Host=localhost;Port=5432;Database={database};SSL Mode=Require;GSS Encryption Mode=Disable";
}
