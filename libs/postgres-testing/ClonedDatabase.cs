namespace B2cStarter.PostgresTesting;

/// <summary>A database of a test's own, which disposing it drops.</summary>
public sealed class ClonedDatabase : IAsyncDisposable
{
    private readonly PostgresServer _server;
    private readonly string _name;

    internal ClonedDatabase(PostgresServer server, string name)
    {
        _server = server;
        _name = name;
    }

    /// <summary>
    /// Connects as the superuser, who owns the tables, and to whom row-level security
    /// doesn't apply.
    /// </summary>
    public string ConnectionString => _server.ConnectionStringTo(_name);

    public async ValueTask DisposeAsync()
    {
        if (_server.IsStopped)
        {
            return;
        }

        // Npgsql keeps a host's idle connections for minutes, so `FORCE` closes them.
        // Otherwise, every test's would add up, until the server refuses another.
        await _server.ExecuteAsync(
            $"DROP DATABASE {PostgresServer.Quoted(_name)} WITH (FORCE)",
            CancellationToken.None
        );
    }
}
