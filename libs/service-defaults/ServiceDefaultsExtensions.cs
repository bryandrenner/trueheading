using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using OpenTelemetry;
using OpenTelemetry.Metrics;
using OpenTelemetry.Trace;

namespace B2cStarter.ServiceDefaults;

/// <summary>
/// The setup every .NET host shares, so that none sets it up again: telemetry,
/// health checks, HTTP resilience, problem details, security headers, the
/// clock, and options validated at startup.
/// </summary>
/// <example>
/// <code>
/// var builder = WebApplication.CreateBuilder(args);
/// builder.AddServiceDefaults();
///
/// var app = builder.Build();
/// app.UseServiceDefaults();
/// // Map the host's own endpoints here.
/// app.Run();
/// </code>
/// </example>
public static class ServiceDefaultsExtensions
{
    public const string HealthPath = "/health";
    public const string AlivePath = "/alive";

    // A check with this tag is about the process itself, so `/alive` runs it.
    // Checks of dependencies, such as the database, run only for `/health`, so
    // a failing dependency doesn't get a healthy process restarted.
    private const string LivenessTag = "live";

    // Npgsql names both its activity source and its meter this, so each query is a span
    // in its request's trace. A span has its query's text, but no parameter's value. Named
    // here, rather than through Npgsql's own OpenTelemetry package, so that a host without
    // a database doesn't reference Npgsql.
    private const string NpgsqlTelemetry = "Npgsql";

    public static TBuilder AddServiceDefaults<TBuilder>(this TBuilder builder)
        where TBuilder : IHostApplicationBuilder
    {
        builder.AddTelemetry();

        builder
            .Services.AddHealthChecks()
            .AddCheck("self", () => HealthCheckResult.Healthy(), [LivenessTag]);

        builder.Services.ConfigureHttpClientDefaults(http => http.AddStandardResilienceHandler());

        builder.Services.AddProblemDetails(options =>
            options.CustomizeProblemDetails = ProblemCodes.AddCode
        );
        // In Development, ASP.NET Core throws a request that it can't bind, such as a
        // query's `true` that isn't a boolean, rather than answering it, so that the
        // developer exception page can show it. Without this, the handler would answer it
        // as an internal error, rather than as the bad request that it is everywhere else.
        builder.Services.Configure<ExceptionHandlerOptions>(options =>
            options.StatusCodeSelector = exception =>
                exception is BadHttpRequestException badRequest
                    ? badRequest.StatusCode
                    : StatusCodes.Status500InternalServerError
        );

        // Code reads the clock only through an injected `TimeProvider`, so that
        // tests can control time. BannedSymbols.txt bans every other clock.
#pragma warning disable RS0030
        builder.Services.TryAddSingleton(TimeProvider.System);
#pragma warning restore RS0030

        return builder;
    }

    public static WebApplication UseServiceDefaults(this WebApplication app)
    {
        // First, so that the headers reach every response, errors included.
        app.UseSecurityHeaders(app.Environment);

        // Each writes problem details, through `AddProblemDetails`. The
        // exception handler sits inside the developer exception page, which
        // ASP.NET Core adds in Development, so even there a response never
        // shows an exception's message or stack trace. The log does.
        app.UseExceptionHandler();
        app.UseStatusCodePages();

        // Both report only a status, such as `Healthy`, so they're safe to
        // serve in every environment, to anyone, such as the orchestrator and the
        // load balancer, even in a host that requires a signed-in caller.
        app.MapHealthChecks(HealthPath).AllowAnonymous();
        app.MapHealthChecks(
                AlivePath,
                new HealthCheckOptions { Predicate = check => check.Tags.Contains(LivenessTag) }
            )
            .AllowAnonymous();

        return app;
    }

    private static void AddTelemetry(this IHostApplicationBuilder builder)
    {
        builder.Services.AddValidatedOptions<TelemetryOptions>(builder.Configuration);

        builder.Logging.AddOpenTelemetry(logging =>
        {
            logging.IncludeFormattedMessage = true;
            logging.IncludeScopes = true;
        });

        var openTelemetry = builder
            .Services.AddOpenTelemetry()
            .WithMetrics(metrics =>
                metrics
                    .AddAspNetCoreInstrumentation()
                    .AddHttpClientInstrumentation()
                    .AddRuntimeInstrumentation()
                    .AddMeter(NpgsqlTelemetry)
            )
            .WithTracing(tracing =>
                tracing
                    .AddSource(builder.Environment.ApplicationName)
                    .AddAspNetCoreInstrumentation(options =>
                        options.Filter = context => !IsHealthRequest(context)
                    )
                    .AddHttpClientInstrumentation()
                    .AddSource(NpgsqlTelemetry)
            );

        // Aspire sets the endpoint locally. A deployed host without one still
        // logs to standard output, which its platform collects.
        if (!string.IsNullOrWhiteSpace(builder.Configuration["OTEL_EXPORTER_OTLP_ENDPOINT"]))
        {
            openTelemetry.UseOtlpExporter();
        }
    }

    // Probes poll these every few seconds, so tracing them would bury real
    // requests.
    private static bool IsHealthRequest(HttpContext context) =>
        context.Request.Path.StartsWithSegments(HealthPath)
        || context.Request.Path.StartsWithSegments(AlivePath);
}
