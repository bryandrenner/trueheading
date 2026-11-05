using System.Diagnostics;

namespace B2cStarter.DbMigrator.Image.Tests;

/// <summary>Runs a program, such as <c>podman</c>, to completion.</summary>
internal static class ExternalCommand
{
    /// <summary>What a program wrote, once it exits.</summary>
    public sealed record Result(int ExitCode, string Output, string Error);

    /// <summary>
    /// Runs the program, and returns what it wrote, whether or not it
    /// succeeded. Kills it if <paramref name="cancellationToken"/> is canceled.
    /// </summary>
    public static async Task<Result> RunAsync(
        string program,
        IReadOnlyList<string> arguments,
        CancellationToken cancellationToken
    )
    {
        var startInfo = new ProcessStartInfo(program, arguments)
        {
            RedirectStandardError = true,
            RedirectStandardOutput = true,
        };

        using var process =
            Process.Start(startInfo)
            ?? throw new InvalidOperationException($"`{program}` didn't start.");

        // Both streams are read at once, so that neither fills its buffer and
        // blocks the program.
        var output = process.StandardOutput.ReadToEndAsync(cancellationToken);
        var error = process.StandardError.ReadToEndAsync(cancellationToken);
        try
        {
            await process.WaitForExitAsync(cancellationToken);
        }
        catch (OperationCanceledException)
        {
            process.Kill(entireProcessTree: true);
            throw;
        }

        return new Result(process.ExitCode, await output, await error);
    }

    /// <summary>
    /// Runs the program, and returns its standard output, or throws with its
    /// standard error if it fails.
    /// </summary>
    public static async Task<string> OutputOfAsync(
        string program,
        IReadOnlyList<string> arguments,
        CancellationToken cancellationToken
    )
    {
        var result = await RunAsync(program, arguments, cancellationToken);
        if (result.ExitCode != 0)
        {
            throw new InvalidOperationException(
                $"`{program} {string.Join(' ', arguments)}` exited with {result.ExitCode}: {result.Error}"
            );
        }

        return result.Output;
    }
}
