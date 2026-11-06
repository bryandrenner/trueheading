using System.Net;
using System.Net.Sockets;
using System.Text;

namespace B2cStarter.Email.Tests;

/// <summary>
/// A stand-in for an SMTP server, on the loopback interface, that accepts a connection,
/// then misbehaves: it refuses service, or says nothing at all.
/// </summary>
/// <example>
/// <code>
/// await using var server = MisbehavingSmtpServer.Start();
/// var sending = sender.SendAsync&lt;...&gt;(...);
/// await server.AcceptAsync(greeting: "554 5.3.2 No service here", cancellationToken);
/// var result = await sending;
/// </code>
/// </example>
internal sealed class MisbehavingSmtpServer : IAsyncDisposable
{
    private readonly TcpListener _listener;
    private readonly List<TcpClient> _connections = [];

    private MisbehavingSmtpServer(TcpListener listener) => _listener = listener;

    public int Port => ((IPEndPoint)_listener.LocalEndpoint).Port;

    public static MisbehavingSmtpServer Start()
    {
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();

        return new MisbehavingSmtpServer(listener);
    }

    /// <summary>A port on the loopback interface where nothing listens.</summary>
    public static int ClosedPort()
    {
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var port = ((IPEndPoint)listener.LocalEndpoint).Port;
        listener.Stop();

        return port;
    }

    /// <summary>
    /// Waits for the sender to connect, then sends it <paramref name="greeting"/>, if
    /// there is one, and leaves the connection open.
    /// </summary>
    public async Task AcceptAsync(string? greeting, CancellationToken cancellationToken)
    {
        var connection = await _listener.AcceptTcpClientAsync(cancellationToken);
        _connections.Add(connection);
        if (greeting is not null)
        {
            await connection
                .GetStream()
                .WriteAsync(Encoding.ASCII.GetBytes($"{greeting}\r\n"), cancellationToken);
        }
    }

    public ValueTask DisposeAsync()
    {
        foreach (var connection in _connections)
        {
            connection.Dispose();
        }
        _listener.Dispose();

        return ValueTask.CompletedTask;
    }
}
