using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Options;

namespace B2cStarter.Api.Tests;

/// <summary>
/// What the API gets from the service defaults: health, errors, headers, and
/// options validated at startup.
/// </summary>
public sealed class ServiceDefaultsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Alive_WithTheDatabaseUnreachable_ReportsHealthy()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    [Fact]
    public async Task Health_WithTheDatabaseUnreachable_ReportsUnhealthy()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("Unhealthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    [Fact]
    public async Task UnknownRoute_GetsANotFoundProblem()
    {
        using var client = factory.CreateSignedInClient();

        using var response = await client.GetAsync("/no-such-route", CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await ReadProblemAsync(response);
        Assert.Equal("notFound", problem.Extensions["code"]?.ToString());
        Assert.False(string.IsNullOrWhiteSpace(problem.Extensions["traceId"]?.ToString()));
    }

    [Fact]
    public async Task UnhandledException_GetsAnInternalErrorProblem_WithoutItsDetails()
    {
        using var failingFactory = factory.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services =>
                services.AddSingleton<HealthCheckService, ThrowingHealthCheckService>()
            )
        );
        using var client = failingFactory.CreateClient();

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync(CancellationToken);
        Assert.DoesNotContain(ThrowingHealthCheckService.Message, body, StringComparison.Ordinal);
        Assert.DoesNotContain(nameof(ThrowingHealthCheckService), body, StringComparison.Ordinal);
        var problem = await ReadProblemAsync(response);
        Assert.Equal("internalError", problem.Extensions["code"]?.ToString());
        Assert.False(string.IsNullOrWhiteSpace(problem.Extensions["traceId"]?.ToString()));
    }

    [Theory]
    [InlineData("/alive")]
    [InlineData("/no-such-route")]
    public async Task EveryResponse_CarriesRestrictiveSecurityHeaders(string path)
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(
            "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            Header(response, "Content-Security-Policy")
        );
        Assert.Equal("nosniff", Header(response, "X-Content-Type-Options"));
        Assert.Equal("DENY", Header(response, "X-Frame-Options"));
        Assert.Equal("no-referrer", Header(response, "Referrer-Policy"));
        Assert.Equal("same-origin", Header(response, "Cross-Origin-Opener-Policy"));
        Assert.Equal("same-origin", Header(response, "Cross-Origin-Resource-Policy"));
        // An endpoint may add to it, as the health checks add `no-cache`.
        Assert.Contains("no-store", Header(response, "Cache-Control"), StringComparison.Ordinal);
    }

    [Fact]
    public async Task OutsideDevelopment_ResponsesRequireHttps()
    {
        using var productionFactory = factory.WithWebHostBuilder(builder =>
            builder.UseEnvironment("Production")
        );
        using var client = productionFactory.CreateClient();

        using var response = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal(
            "max-age=31536000; includeSubDomains",
            Header(response, "Strict-Transport-Security")
        );
    }

    [Fact]
    public void MissingServiceName_FailsStartup_NamingTheOption()
    {
        using var unnamedFactory = factory.WithWebHostBuilder(builder =>
            builder.UseSetting("OTEL_SERVICE_NAME", "")
        );

        var error = Assert.Throws<OptionsValidationException>(() => unnamedFactory.CreateClient());

        Assert.Contains("OTEL_SERVICE_NAME", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void MissingConnectionString_FailsStartup_NamingTheSetting()
    {
        using var unconnectedFactory = factory.WithWebHostBuilder(builder =>
            builder.UseSetting("ConnectionStrings:database", "")
        );

        var error = Assert.Throws<OptionsValidationException>(() =>
            unconnectedFactory.CreateClient()
        );

        Assert.Contains("ConnectionStrings__database", error.Message, StringComparison.Ordinal);
    }

    private static async Task<ProblemDetails> ReadProblemAsync(HttpResponseMessage response)
    {
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>(CancellationToken);
        Assert.NotNull(problem);

        return problem;
    }

    private static string? Header(HttpResponseMessage response, string name) =>
        response.Headers.TryGetValues(name, out var values)
        || response.Content.Headers.TryGetValues(name, out values)
            ? string.Join(", ", values)
            : null;

    // Fails the way an unexpected bug would, from inside a real endpoint.
    private sealed class ThrowingHealthCheckService : HealthCheckService
    {
        public const string Message = "A detail that must not reach the client";

        public override Task<HealthReport> CheckHealthAsync(
            Func<HealthCheckRegistration, bool>? predicate,
            CancellationToken cancellationToken = default
        ) => throw new InvalidOperationException(Message);
    }
}
