namespace B2cStarter.WebClient.Image.Tests;

/// <summary>
/// Runs the web client's image once for a test class, as <c>nx package web-client</c>
/// built it for <c>HEAD</c>, with its port published on loopback, and removes it after
/// its last test.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(WebClientContainerFixture webClient) : IClassFixture&lt;WebClientContainerFixture&gt;
/// {
///     [Fact]
///     public async Task MyTest()
///     {
///         using var client = webClient.CreateHttpClient();
///         // ...
///     }
/// }
/// </code>
/// </example>
public sealed class WebClientContainerFixture : IAsyncLifetime
{
    // ASP.NET Core's port in Microsoft's images, which set it through
    // `ASPNETCORE_HTTP_PORTS`.
    private const int ContainerPort = 8080;

    private static readonly TimeSpan StartTimeout = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan PollInterval = TimeSpan.FromMilliseconds(100);

    private string? _id;
    private Uri? _baseAddress;

    private string Id =>
        _id ?? throw new InvalidOperationException("The container hasn't started.");

    public async ValueTask InitializeAsync()
    {
        using var timeout = new CancellationTokenSource(StartTimeout);
        var image = await LocalImageAsync(timeout.Token);

        // Not `--rm`, so that if the BFF exits at startup, its output is still there to
        // show. `DisposeAsync` removes the container.
        _id = (
            await PodmanAsync(
                [
                    "run",
                    "--detach",
                    "--publish",
                    $"127.0.0.1::{ContainerPort}",
                    "--env",
                    "OTEL_SERVICE_NAME=web-client",
                    // Required, though nothing listens there. How the BFF forwards to the
                    // API is covered by the component tests.
                    "--env",
                    "Api__Url=http://127.0.0.1:9",
                    // Required too, though nothing answers there. The BFF reads the
                    // identity host's discovery only once someone signs in, which the
                    // component tests cover.
                    "--env",
                    "Oidc__Authority=https://auth.example.test",
                    "--env",
                    "Oidc__ClientId=web-client",
                    "--env",
                    "Oidc__ClientSecret=a-stand-in-secret",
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

    public async ValueTask DisposeAsync()
    {
        if (_id is not null)
        {
            await PodmanAsync(["rm", "--force", "--ignore", _id], CancellationToken.None);
        }
    }

    // Named as `nx package web-client` tags it.
    private static async Task<string> LocalImageAsync(CancellationToken cancellationToken)
    {
        var commit = (
            await ExternalCommand.OutputOfAsync("git", ["rev-parse", "HEAD"], cancellationToken)
        ).Trim();
        var image = $"b2c-starter-web-client:{commit}";

        var exists = await ExternalCommand.RunAsync(
            "podman",
            ["image", "exists", image],
            cancellationToken
        );
        if (exists.ExitCode != 0)
        {
            throw new InvalidOperationException(
                $"Podman has no image {image}. Build it with `npx nx package web-client`, and check that Podman is running."
            );
        }

        return image;
    }

    private async Task<Uri> PublishedAddressAsync(CancellationToken cancellationToken)
    {
        // Prints the host's address, such as `127.0.0.1:49152`.
        var output = await PodmanAsync(["port", Id, $"{ContainerPort}/tcp"], cancellationToken);
        return new Uri($"http://{output.Split('\n')[0].Trim()}/");
    }

    // If the BFF exits, such as for a missing build, or never answers, fails with its
    // output.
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

            problem = "The BFF exited at startup.";
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            problem =
                $"The BFF didn't answer at {baseAddress}alive within {StartTimeout.TotalSeconds} seconds.";
        }

        var logs = await ExternalCommand.RunAsync("podman", ["logs", Id], CancellationToken.None);
        throw new InvalidOperationException($"{problem} Its output:\n{logs.Output}{logs.Error}");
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
