namespace B2cStarter.PostgresTesting;

/// <summary>
/// A migrated database that nothing connects to, which <see cref="CloneAsync"/> copies.
/// </summary>
public sealed class DatabaseTemplate
{
    private readonly PostgresServer _server;
    private readonly string _name;

    internal DatabaseTemplate(PostgresServer server, string name)
    {
        _server = server;
        _name = name;
    }

    /// <summary>
    /// Copies the database, with its tables, their rows, such as the migrations' history,
    /// and its policies, grants, and default privileges, in far less time than migrating
    /// another takes.
    /// </summary>
    /// <remarks>
    /// PostgreSQL doesn't copy what's granted on the database itself, with
    /// <c>GRANT … ON DATABASE</c>, nor its settings, from <c>ALTER DATABASE … SET</c>. No
    /// migration uses either.
    /// </remarks>
    public async Task<ClonedDatabase> CloneAsync(CancellationToken cancellationToken)
    {
        var name = $"{_name}_{Guid.NewGuid():N}";
        await _server.ExecuteAsync(
            $"CREATE DATABASE {PostgresServer.Quoted(name)} TEMPLATE {PostgresServer.Quoted(_name)}",
            cancellationToken
        );

        return new ClonedDatabase(_server, name);
    }
}
