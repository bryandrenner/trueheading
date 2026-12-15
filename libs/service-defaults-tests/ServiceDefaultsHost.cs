using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Hosting;

namespace B2cStarter.ServiceDefaults.Tests;

/// <summary>
/// A host with nothing but the service defaults, a dependency that's failing, an endpoint
/// that throws, and one that takes a boolean. It runs in memory.
/// </summary>
internal sealed class ServiceDefaultsHost(WebApplication app) : IAsyncDisposable
{
    public const string ThrowingPath = "/throws";
    public const string ExceptionMessage = "A detail that must not reach the client";

    /// <summary>An endpoint that takes a boolean, `flag`, from its query.</summary>
    public const string FlagPath = "/flag";

    /// <exception cref="Exception">The host refused to start, such as for a missing setting.</exception>
    public static async Task<ServiceDefaultsHost> StartAsync(
        string? environmentName = null,
        string serviceName = "service-defaults-tests"
    )
    {
        var builder = WebApplication.CreateBuilder(
            new WebApplicationOptions
            {
                EnvironmentName = environmentName ?? Environments.Development,
            }
        );
        builder.WebHost.UseTestServer();
        builder.Configuration.AddInMemoryCollection(
            new Dictionary<string, string?> { ["OTEL_SERVICE_NAME"] = serviceName }
        );
        builder.AddServiceDefaults();
        builder
            .Services.AddHealthChecks()
            .AddCheck("a dependency", () => HealthCheckResult.Unhealthy());

        var app = builder.Build();
        try
        {
            app.UseServiceDefaults();
            app.MapGet(
                ThrowingPath,
                string () => throw new InvalidOperationException(ExceptionMessage)
            );
            app.MapGet(FlagPath, (bool? flag) => flag is true ? "on" : "off");
            await app.StartAsync(TestContext.Current.CancellationToken);
        }
        catch
        {
            await app.DisposeAsync();
            throw;
        }

        return new ServiceDefaultsHost(app);
    }

    public HttpClient CreateClient() => app.GetTestClient();

    public ValueTask DisposeAsync() => app.DisposeAsync();
}
