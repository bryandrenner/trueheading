using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// Hosts the identity host in memory, in Development, with the settings that Aspire
/// would give it, except that nothing listens at its database's, its SMTP server's, or
/// its Vite dev server's address, and it has no clients to register, so that these tests
/// start no container.
/// Its web root is a small stand-in for the sign-in UI's production build, for a test
/// that runs it outside Development. A test that needs other settings derives a factory
/// from it with <c>WithWebHostBuilder</c>. A test that needs a real database goes in
/// <c>apps/identity-database-tests</c>.
/// </summary>
public sealed class IdentityFactory : WebApplicationFactory<Program>
{
    public const string SpaBuildTitle = "Stand-in for the sign-in UI";

    // Port 1 refuses a connection at once, rather than timing out.
    public const string UnreachableUrl = "http://127.0.0.1:1";

    /// <summary>Where sign-in links point.</summary>
    public const string PublicUrl = "https://auth.example.test";

    private readonly DirectoryInfo _webRoot = Directory.CreateTempSubdirectory("identity-spa-");

    public IdentityFactory() =>
        File.WriteAllText(
            Path.Combine(_webRoot.FullName, "index.html"),
            $"<!doctype html><html lang=\"en\"><head><title>{SpaBuildTitle}</title></head><body></body></html>"
        );

    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder
            .UseSetting("OTEL_SERVICE_NAME", "identity-tests")
            .UseSetting(
                "ConnectionStrings:identityDatabase",
                "Host=127.0.0.1;Port=1;Database=b2c_starter_identity;Username=nobody"
            )
            .UseSetting("ViteDevServer:Url", UnreachableUrl)
            .UseSetting("Email:SmtpHost", "127.0.0.1")
            .UseSetting("Email:SmtpPort", "1")
            .UseSetting("Email:SmtpSecurity", "None")
            .UseSetting("Email:SenderAddress", "sign-in@example.test")
            .UseSetting("Email:SenderName", "B2C Starter")
            .UseSetting("SignIn:PublicUrl", PublicUrl)
            .UseWebRoot(_webRoot.FullName);

    // The host's `Program` runs on its own thread, and starts the host itself, while
    // the factory's `StartAsync` first reads a service from the host, then waits for that
    // start. When startup fails, such as on an invalid setting, the host is disposed, and
    // if that happens before the factory reads the service, `CreateClient` throws an
    // `ObjectDisposedException` rather than the startup's error. So the host's start
    // waits here until the factory's `StartAsync` has read the service, which it does
    // before it first awaits. See https://github.com/dotnet/aspnetcore/issues/69684.
    protected override IHost CreateHost(IHostBuilder builder)
    {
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

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        _webRoot.Delete(recursive: true);
    }

    // Replaces the console lifetime, whose Ctrl+C handling an in-memory host doesn't need.
    private sealed class GatedLifetime(Task gate) : IHostLifetime
    {
        public Task WaitForStartAsync(CancellationToken cancellationToken) =>
            gate.WaitAsync(cancellationToken);

        public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
    }
}
