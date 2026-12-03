namespace B2cStarter.Api.Image.Tests;

/// <summary>
/// Runs PostgreSQL once for a test class, as RDS does, with TLS on and a password
/// required, and the API's image against it, as <c>nx package api</c> built it for
/// <c>HEAD</c>, and removes both after its last test. The API's container gets only
/// the settings that the task definition in <c>apps/api/infra/service.tf</c> sets,
/// and its port is published on loopback.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(ApiContainerFixture api) : IClassFixture&lt;ApiContainerFixture&gt;
/// {
///     [Fact]
///     public async Task MyTest()
///     {
///         using var client = api.CreateHttpClient();
///         // ...
///     }
/// }
/// </code>
/// </example>
public sealed class ApiContainerFixture : IAsyncLifetime
{
    // ASP.NET Core's port in Microsoft's images, which set it through
    // `ASPNETCORE_HTTP_PORTS`.
    private const int ContainerPort = 8080;

    // Pinned by tag and digest, as the AppHost's is, so update them together.
    private const string PostgresImage =
        "docker.io/library/postgres:18.6@sha256:bd5dfa494a5a259704365813dbfa5fa6b3e69be7348d43b547f540c730478583";

    // These tests are of the image, rather than of the role that the API connects as,
    // which the DB migrator's image tests cover, so they use the image's own. The
    // password has what would break a connection string, if anything joined it into
    // one.
    private const string DatabaseUsername = "postgres";
    private const string DatabasePassword = "a;b=c d'e";

    // Long enough for a cold pull of PostgreSQL's image on a CI runner.
    private static readonly TimeSpan StartTimeout = TimeSpan.FromMinutes(2);
    private static readonly TimeSpan PollInterval = TimeSpan.FromMilliseconds(100);

    private string? _postgresId;
    private string? _id;
    private Uri? _baseAddress;

    private string PostgresId =>
        _postgresId ?? throw new InvalidOperationException("PostgreSQL hasn't started.");

    private string Id =>
        _id ?? throw new InvalidOperationException("The container hasn't started.");

    public async ValueTask InitializeAsync()
    {
        using var timeout = new CancellationTokenSource(StartTimeout);
        var image = await LocalImageAsync(timeout.Token);
        await StartPostgresAsync(timeout.Token);

        // In PostgreSQL's network namespace, so that it needs no network of its own,
        // and no name resolution, which a runner may lack. So PostgreSQL's container
        // publishes the API's port.
        //
        // Not `--rm`, so that if the API exits at startup, its output is still
        // there to show. `DisposeAsync` removes the container.
        _id = (
            await PodmanAsync(
                [
                    "run",
                    "--detach",
                    "--network",
                    $"container:{PostgresId}",
                    "--env",
                    "OTEL_SERVICE_NAME=api",
                    "--env",
                    "ConnectionStrings__database=Host=localhost;Port=5432;Database=postgres;SSL Mode=Require;GSS Encryption Mode=Disable",
                    "--env",
                    $"PGUSER={DatabaseUsername}",
                    "--env",
                    $"PGPASSWORD={DatabasePassword}",
                    // Required, though nothing answers there. The API reads the identity
                    // host's discovery only once a call carries an access token, which
                    // the component tests cover.
                    "--env",
                    "Oidc__Authority=https://auth.example.test",
                    // Stand-ins for what only a deployment would supply, which the API
                    // needs to start.
                    "--env",
                    "Join__TermsUrl=https://example.test/terms",
                    "--env",
                    "Join__PrivacyPolicyUrl=https://example.test/privacy",
                    "--env",
                    "Join__HomepageUrl=https://example.test",
                    image,
                ],
                timeout.Token
            )
        ).Trim();

        _baseAddress = await PublishedAddressAsync(timeout.Token);
        await WaitUntilAliveAsync(_baseAddress, timeout.Token);
    }

    /// <summary>A client that calls the container's published port.</summary>
    public HttpClient CreateHttpClient() =>
        new()
        {
            BaseAddress =
                _baseAddress
                ?? throw new InvalidOperationException("The container hasn't started."),
        };

    /// <summary>The user, by name or UID, of each process in the container.</summary>
    public async Task<IReadOnlyList<string>> ProcessUsersAsync(CancellationToken cancellationToken)
    {
        // Prints a `USER` heading, then one line per process.
        var output = await PodmanAsync(["top", Id, "user"], cancellationToken);
        return
        [
            .. output
                .Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Skip(1),
        ];
    }

    /// <summary>All that the API has written so far.</summary>
    public async Task<string> OutputAsync(CancellationToken cancellationToken)
    {
        var logs = await ExternalCommand.RunAsync("podman", ["logs", Id], cancellationToken);
        return logs.Output + logs.Error;
    }

    public async ValueTask DisposeAsync()
    {
        if (_id is not null)
        {
            await PodmanAsync(["rm", "--force", "--ignore", _id], CancellationToken.None);
        }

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

    // The image's default trusts a connection from inside its container, which is
    // where the API's comes from, so nothing would check a password. The certificate
    // is one that the image ships, which `SSL Mode=Require` accepts, as it does RDS's,
    // without checking who signed it.
    private async Task StartPostgresAsync(CancellationToken cancellationToken)
    {
        _postgresId = (
            await PodmanAsync(
                [
                    "run",
                    "--detach",
                    "--publish",
                    $"127.0.0.1::{ContainerPort}",
                    "--env",
                    $"POSTGRES_PASSWORD={DatabasePassword}",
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
                cancellationToken
            )
        ).Trim();

        // Over TCP, since the image's first start also runs a temporary server, for
        // its setup, which listens only on its socket.
        for (; ; )
        {
            var ready = await ExternalCommand.RunAsync(
                "podman",
                [
                    "exec",
                    PostgresId,
                    "pg_isready",
                    "--host",
                    "127.0.0.1",
                    "--username",
                    DatabaseUsername,
                ],
                cancellationToken
            );
            if (ready.ExitCode == 0)
            {
                return;
            }

            await Task.Delay(PollInterval, cancellationToken);
        }
    }

    // Named as `nx package api` tags it.
    private static async Task<string> LocalImageAsync(CancellationToken cancellationToken)
    {
        var commit = (
            await ExternalCommand.OutputOfAsync("git", ["rev-parse", "HEAD"], cancellationToken)
        ).Trim();
        var image = $"b2c-starter-api:{commit}";

        var exists = await ExternalCommand.RunAsync(
            "podman",
            ["image", "exists", image],
            cancellationToken
        );
        if (exists.ExitCode != 0)
        {
            throw new InvalidOperationException(
                $"Podman has no image {image}. Build it with `npx nx package api`, and check that Podman is running."
            );
        }

        return image;
    }

    private async Task<Uri> PublishedAddressAsync(CancellationToken cancellationToken)
    {
        // Prints the host's address, such as `127.0.0.1:49152`.
        var output = await PodmanAsync(
            ["port", PostgresId, $"{ContainerPort}/tcp"],
            cancellationToken
        );
        return new Uri($"http://{output.Split('\n')[0].Trim()}/");
    }

    // Polls `/alive`, rather than `/health`, so that the tests see the health
    // check's own answer. If the API exits, such as for a missing setting, or
    // never answers, fails with its output.
    private async Task WaitUntilAliveAsync(Uri baseAddress, CancellationToken cancellationToken)
    {
        using var client = new HttpClient { BaseAddress = baseAddress };
        string problem;
        try
        {
            while (await IsRunningAsync(cancellationToken))
            {
                if (await IsAliveAsync(client, cancellationToken))
                {
                    return;
                }

                await Task.Delay(PollInterval, cancellationToken);
            }

            problem = "The API exited at startup.";
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            problem =
                $"The API didn't answer at {baseAddress}alive within {StartTimeout.TotalSeconds} seconds.";
        }

        throw new InvalidOperationException(
            $"{problem} Its output:\n{await OutputAsync(CancellationToken.None)}"
        );
    }

    private async Task<bool> IsRunningAsync(CancellationToken cancellationToken) =>
        (
            await PodmanAsync(
                ["container", "inspect", "--format", "{{.State.Running}}", Id],
                cancellationToken
            )
        ).Trim() == "true";

    private static async Task<bool> IsAliveAsync(
        HttpClient client,
        CancellationToken cancellationToken
    )
    {
        try
        {
            using var response = await client.GetAsync("/alive", cancellationToken);
            return response.IsSuccessStatusCode;
        }
        catch (HttpRequestException)
        {
            // Not listening yet.
            return false;
        }
    }

    private static Task<string> PodmanAsync(
        IReadOnlyList<string> arguments,
        CancellationToken cancellationToken
    ) => ExternalCommand.OutputOfAsync("podman", arguments, cancellationToken);
}
