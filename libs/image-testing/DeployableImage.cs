using System.Diagnostics;
using Docker.DotNet;
using Docker.DotNet.Models;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Configurations;
using DotNet.Testcontainers.Containers;
using DotNet.Testcontainers.Images;

namespace B2cStarter.ImageTesting;

/// <summary>How a run of an image ended, and all that it wrote.</summary>
public sealed record ImageRun(long ExitCode, string Output);

/// <summary>
/// Runs a deployable's image through Testcontainers, with what Testcontainers lacks.
/// </summary>
/// <example>
/// <code>
/// var container = DeployableImage
///     .NewContainer("api")
///     .WithPortBinding(8080, assignRandomHostPort: true)
///     .WithCreateParameterModifier(DeployableImage.PublishOnLoopback)
///     .WithWaitStrategy(…)
///     .Build();
/// await container.StartOrExplainAsync(TimeSpan.FromMinutes(1), cancellationToken);
/// </code>
/// </example>
public static class DeployableImage
{
    private const string RepositoryPrefix = "b2c-starter-";

    /// <summary>
    /// A container of the image that <c>nx package</c> built for <c>HEAD</c>, which is
    /// only on this machine, so it's never pulled.
    /// </summary>
    /// <remarks>
    /// The name leaves out Podman's <c>localhost/</c>, which Docker Engine doesn't add.
    /// Podman finds the image without it.
    /// </remarks>
    /// <param name="deployable">The deployable's Nx project, such as <c>api</c>.</param>
    public static ContainerBuilder NewContainer(string deployable) =>
        new ContainerBuilder(NameOf(deployable)).WithImagePullPolicy(PullPolicy.Never);

    /// <summary>
    /// Publishes each port on loopback alone. Testcontainers publishes them on every
    /// interface.
    /// </summary>
    public static void PublishOnLoopback(CreateContainerParameters parameters)
    {
        ArgumentNullException.ThrowIfNull(parameters);

        var ports =
            parameters.HostConfig?.PortBindings
            ?? throw new ArgumentException("The container publishes no port.", nameof(parameters));
        foreach (var binding in ports.Values.SelectMany(port => port))
        {
            binding.HostIP = "127.0.0.1";
        }
    }

    /// <summary>
    /// Starts the container, and waits until it's ready. If it never is, fails with its
    /// output, which Testcontainers shows only if the container exits.
    /// </summary>
    public static Task StartOrExplainAsync(
        this IContainer container,
        TimeSpan timeout,
        CancellationToken cancellationToken
    ) =>
        FinishOrExplainAsync(
            container,
            container.StartAsync,
            "wasn't ready",
            timeout,
            cancellationToken
        );

    /// <summary>
    /// Runs a container until it exits, whether or not it succeeds, and removes it. If it
    /// never exits, fails with its output.
    /// </summary>
    public static async Task<ImageRun> RunToExitAsync(
        this ContainerBuilder builder,
        TimeSpan timeout,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(builder);

        await using var container = builder.Build();
        var exitCode = 0L;
        await FinishOrExplainAsync(
            container,
            async token =>
            {
                await container.StartAsync(token);
                exitCode = await container.GetExitCodeAsync(token);
            },
            "didn't exit",
            timeout,
            cancellationToken
        );

        return new ImageRun(exitCode, await container.OutputAsync(cancellationToken));
    }

    /// <summary>All that the container has written so far.</summary>
    public static async Task<string> OutputAsync(
        this IContainer container,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(container);

        var (output, error) = await container.GetLogsAsync(
            timestampsEnabled: false,
            ct: cancellationToken
        );
        return output + error;
    }

    /// <summary>The user, by name or UID, of each process in the container.</summary>
    /// <remarks>
    /// Asks the container's engine, since a chiseled image has no <c>ps</c> to run. The
    /// engine's default columns start with the user's, in Podman and Docker Engine alike.
    /// </remarks>
    public static async Task<IReadOnlyList<string>> ProcessUsersAsync(
        this IContainer container,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(container);

        using var engine = NewEngineClient();
        var processes = await engine.Containers.ListProcessesAsync(
            container.Id,
            new ContainerListProcessesParameters(),
            cancellationToken
        );
        if (processes.Titles is not ["UID", ..])
        {
            throw new InvalidOperationException(
                $"The processes' first column isn't their user: {string.Join(' ', processes.Titles)}"
            );
        }

        return [.. processes.Processes.Select(process => process[0])];
    }

    /// <summary>The user that a deployable's image runs as, by name or UID.</summary>
    /// <param name="deployable">The deployable's Nx project, such as <c>api</c>.</param>
    /// <param name="cancellationToken">Cancels the request.</param>
    public static async Task<string> ImageUserAsync(
        string deployable,
        CancellationToken cancellationToken
    )
    {
        using var engine = NewEngineClient();
        var image = await engine.Images.InspectImageAsync(NameOf(deployable), cancellationToken);

        return image.Config?.User ?? string.Empty;
    }

    // Testcontainers shares no client of its own.
    private static DockerClient NewEngineClient() =>
        TestcontainersSettings.OS.DockerEndpointAuthConfig.GetDockerClientBuilder().Build();

    private static string NameOf(string deployable) =>
        $"{RepositoryPrefix}{deployable}:{HeadCommit()}";

    private static async Task FinishOrExplainAsync(
        IContainer container,
        Func<CancellationToken, Task> action,
        string problem,
        TimeSpan timeout,
        CancellationToken cancellationToken
    )
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(timeout);
        try
        {
            await action(limit.Token);
        }
        catch (DockerImageNotFoundException exception)
        {
            var deployable = container.Image.Repository.Replace(
                RepositoryPrefix,
                string.Empty,
                StringComparison.Ordinal
            );
            throw new InvalidOperationException(
                $"There's no image {container.Image.FullName}. Build it with `nx package {deployable}`.",
                exception
            );
        }
        // Testcontainers may report the cancellation as either. Until the container's
        // created, such as during a slow pull, it has no output to show.
        catch (Exception exception)
            when (exception is OperationCanceledException or TimeoutException
                && !cancellationToken.IsCancellationRequested
                && container.State != TestcontainersStates.Undefined
            )
        {
            throw new InvalidOperationException(
                $"The container of {container.Image.FullName} {problem} within {timeout.TotalSeconds} seconds. Its output:\n{await container.OutputAsync(CancellationToken.None)}",
                exception
            );
        }
    }

    private static string HeadCommit()
    {
        var startInfo = new ProcessStartInfo("git", ["rev-parse", "HEAD"])
        {
            RedirectStandardOutput = true,
        };
        using var git =
            Process.Start(startInfo) ?? throw new InvalidOperationException("`git` didn't start.");
        var commit = git.StandardOutput.ReadToEnd().Trim();
        git.WaitForExit();

        return git.ExitCode == 0
            ? commit
            : throw new InvalidOperationException(
                $"`git rev-parse HEAD` exited with {git.ExitCode}."
            );
    }
}
