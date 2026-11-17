using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace B2cStarter.HostTesting;

/// <summary>
/// A <see cref="WebApplicationFactory{TEntryPoint}"/> whose <c>CreateClient</c> throws the
/// host's own startup error, such as an <c>OptionsValidationException</c> for an invalid
/// setting, every time. Host a deployable in a test with it, or with a factory derived
/// from it, rather than with <see cref="WebApplicationFactory{TEntryPoint}"/>.
/// </summary>
/// <remarks>
/// The host's <c>Program</c> runs on its own thread, and starts the host itself, while
/// the factory's <c>StartAsync</c> first reads a service from the host, then waits for
/// that start. When startup fails, the host is disposed, and if that happens before the
/// factory reads the service, <c>CreateClient</c> throws an
/// <see cref="ObjectDisposedException"/> rather than the startup's error. So the host's
/// start waits here until the factory's <c>StartAsync</c> has read the service, which it
/// does before it first awaits. See https://github.com/dotnet/aspnetcore/issues/69684.
/// </remarks>
public class HostFactory<TEntryPoint> : WebApplicationFactory<TEntryPoint>
    where TEntryPoint : class
{
    protected override IHost CreateHost(IHostBuilder builder)
    {
        ArgumentNullException.ThrowIfNull(builder);

        var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        builder.ConfigureServices(services =>
            services.AddSingleton<IHostLifetime>(new GatedLifetime(gate.Task))
        );

        var host = builder.Build();
        var started = host.StartAsync();
        gate.SetResult();
        started.GetAwaiter().GetResult();

        return host;
    }

    // Replaces the console lifetime, whose Ctrl+C handling an in-memory host doesn't need.
    private sealed class GatedLifetime(Task gate) : IHostLifetime
    {
        public Task WaitForStartAsync(CancellationToken cancellationToken) =>
            gate.WaitAsync(cancellationToken);

        public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
    }
}
