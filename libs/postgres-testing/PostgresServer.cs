using Npgsql;
using Testcontainers.PostgreSql;

namespace B2cStarter.PostgresTesting;

/// <summary>
/// PostgreSQL in a container, for a test assembly to start once, and to share. It migrates
/// each database that the tests need once, into a <see cref="DatabaseTemplate"/>, and each
/// test gets a clone, so that no test sees another's data.
/// </summary>
/// <remarks>
/// A role belongs to the whole server, so every clone shares it, and its password.
/// </remarks>
public sealed class PostgresServer : IAsyncDisposable
{
    // Pinned by tag and digest, as the AppHost's is, so update them together.
    private const string PostgresImage =
        "docker.io/library/postgres:18.6@sha256:bd5dfa494a5a259704365813dbfa5fa6b3e69be7348d43b547f540c730478583";

    // With a password of its own, since a container may get the host port of one that's
    // gone. Their connection strings would otherwise be the same, and Npgsql would hand
    // this one a pooled connection to the other.
    private readonly PostgreSqlContainer _container = new PostgreSqlBuilder(PostgresImage)
        .WithPassword(Guid.NewGuid().ToString("N"))
        .Build();

    /// <summary>Whether it's been stopped, so that its databases are gone already.</summary>
    internal bool IsStopped { get; private set; }

    public Task StartAsync(CancellationToken cancellationToken) =>
        _container.StartAsync(cancellationToken);

    /// <summary>
    /// Takes every database away, as an outage would. A test that stops a server needs one
    /// of its own.
    /// </summary>
    public Task StopAsync(CancellationToken cancellationToken)
    {
        IsStopped = true;
        return _container.StopAsync(cancellationToken);
    }

    /// <summary>Creates a database, to clone once it's migrated.</summary>
    /// <param name="name">Its name, which each clone's starts with.</param>
    /// <param name="migrateAsync">
    /// Migrates the database at a connection string, as the superuser, and creates the
    /// roles that its tests connect as.
    /// </param>
    /// <param name="cancellationToken">Cancels the creation.</param>
    public async Task<DatabaseTemplate> CreateTemplateAsync(
        string name,
        Func<string, Task> migrateAsync,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(migrateAsync);

        await ExecuteAsync($"CREATE DATABASE {Quoted(name)}", cancellationToken);
        var connectionString = ConnectionStringTo(name);
        await migrateAsync(connectionString);

        // PostgreSQL refuses to clone a database that anything is connected to, such as
        // one of Npgsql's idle connections. Nothing can connect to it again.
        await using (var connection = new NpgsqlConnection(connectionString))
        {
            NpgsqlConnection.ClearPool(connection);
        }

        await ExecuteAsync(
            $"ALTER DATABASE {Quoted(name)} WITH ALLOW_CONNECTIONS false",
            cancellationToken
        );

        return new DatabaseTemplate(this, name);
    }

    public ValueTask DisposeAsync() => _container.DisposeAsync();

    /// <summary>Connects to a database as the superuser.</summary>
    internal string ConnectionStringTo(string database) =>
        new NpgsqlConnectionStringBuilder(_container.GetConnectionString())
        {
            Database = database,
        }.ConnectionString;

    /// <summary>
    /// Runs a statement in the server's own database, outside a transaction, which creating
    /// and dropping a database need.
    /// </summary>
    internal async Task ExecuteAsync(string statement, CancellationToken cancellationToken)
    {
        await using var connection = new NpgsqlConnection(_container.GetConnectionString());
        await connection.OpenAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = statement;
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    // PostgreSQL takes no parameters in these statements.
    internal static string Quoted(string identifier)
    {
        using var builder = new NpgsqlCommandBuilder();
        return builder.QuoteIdentifier(identifier);
    }
}
