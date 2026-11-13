namespace B2cStarter.Identity.Image.Tests;

/// <summary>How a run of the identity host's image ended, and all that it wrote.</summary>
public sealed record IdentityRun(int ExitCode, string Output);

/// <summary>
/// Runs the identity host's image once for a test class, as <c>nx package identity</c>
/// built it for <c>HEAD</c>, outside Development, with throwaway signing and encryption
/// certificates, and its port published on loopback, and removes it after its last
/// test. That it starts at all shows that the image can normalize text, which it
/// refuses to start without. Nothing listens at its database's address, since what it does with the
/// database is covered by <c>apps/identity-database-tests</c>.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(IdentityContainerFixture identity) : IClassFixture&lt;IdentityContainerFixture&gt;
/// {
///     [Fact]
///     public async Task MyTest()
///     {
///         using var client = identity.CreateHttpClient();
///         // ...
///     }
/// }
/// </code>
/// </example>
public sealed class IdentityContainerFixture : IAsyncLifetime
{
    // ASP.NET Core's port in Microsoft's images, which set it through
    // `ASPNETCORE_HTTP_PORTS`.
    private const int ContainerPort = 8080;

    private static readonly TimeSpan StartTimeout = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan PollInterval = TimeSpan.FromMilliseconds(100);

    private string? _image;
    private string? _id;
    private Uri? _baseAddress;

    private string Image =>
        _image ?? throw new InvalidOperationException("The identity host's image wasn't found.");

    private string Id =>
        _id ?? throw new InvalidOperationException("The container hasn't started.");

    /// <summary>
    /// Every setting the image needs to start, each such as <c>NAME=value</c>, so that a
    /// test can leave one out.
    /// </summary>
    public static IReadOnlyList<string> RequiredSettings { get; } =
    [
        "OTEL_SERVICE_NAME=identity",
        // Port 9 is discard, so nothing answers there.
        "ConnectionStrings__identityDatabase=Host=127.0.0.1;Port=9;Database=b2c_starter_identity",
        $"OidcCertificates__Signing={TestCertificates.NewBase64Pkcs12("signing")}",
        $"OidcCertificates__Encryption={TestCertificates.NewBase64Pkcs12("encryption")}",
        // Nothing answers at port 9 either. No test here sends email.
        "Email__SmtpHost=127.0.0.1",
        "Email__SmtpPort=9",
        "Email__SenderAddress=sign-in@example.test",
        "Email__SenderName=B2C Starter",
        "SignIn__PublicUrl=https://auth.example.test",
    ];

    public async ValueTask InitializeAsync()
    {
        using var timeout = new CancellationTokenSource(StartTimeout);
        _image = await LocalImageAsync(timeout.Token);

        // Not `--rm`, so that if the host exits at startup, its output is still there to
        // show. `DisposeAsync` removes the container.
        _id = (
            await PodmanAsync(
                [
                    "run",
                    "--detach",
                    "--publish",
                    $"127.0.0.1::{ContainerPort}",
                    .. EnvironmentArguments(RequiredSettings),
                    Image,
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

    /// <summary>
    /// Runs another container from the image with only the settings that are given,
    /// each such as <c>NAME=value</c>, until it exits, and returns its exit code and
    /// output.
    /// </summary>
    /// <remarks>
    /// With an init process, as a deployment's task definition needs to give it, through
    /// <c>initProcessEnabled</c>. As PID 1, the host would never exit after an unhandled
    /// exception, since the kernel ignores the runtime's <c>SIGABRT</c> to PID 1 (see
    /// docs/engineering/debt.md).
    /// </remarks>
    public async Task<IdentityRun> RunToExitAsync(
        IEnumerable<string> settings,
        CancellationToken cancellationToken
    )
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(StartTimeout);
        var result = await ExternalCommand.RunAsync(
            "podman",
            ["run", "--rm", "--init", .. EnvironmentArguments(settings), Image],
            timeout.Token
        );

        return new IdentityRun(result.ExitCode, result.Output + result.Error);
    }

    public async ValueTask DisposeAsync()
    {
        if (_id is not null)
        {
            await PodmanAsync(["rm", "--force", "--ignore", _id], CancellationToken.None);
        }
    }

    private static IEnumerable<string> EnvironmentArguments(IEnumerable<string> settings) =>
        settings.SelectMany(setting => new[] { "--env", setting });

    // Named as `nx package identity` tags it.
    private static async Task<string> LocalImageAsync(CancellationToken cancellationToken)
    {
        var commit = (
            await ExternalCommand.OutputOfAsync("git", ["rev-parse", "HEAD"], cancellationToken)
        ).Trim();
        var image = $"b2c-starter-identity:{commit}";

        var exists = await ExternalCommand.RunAsync(
            "podman",
            ["image", "exists", image],
            cancellationToken
        );
        if (exists.ExitCode != 0)
        {
            throw new InvalidOperationException(
                $"Podman has no image {image}. Build it with `npx nx package identity`, and check that Podman is running."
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

    // If the host exits, such as for a missing setting, or never answers, fails with
    // its output.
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

            problem = "The identity host exited at startup.";
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            problem =
                $"The identity host didn't answer at {baseAddress}alive within {StartTimeout.TotalSeconds} seconds.";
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
