using System.Net;
using B2cStarter.HostTesting;
using Microsoft.Extensions.Options;

namespace B2cStarter.ServiceDefaults.Tests;

/// <summary>
/// What every .NET host gets from the service defaults: health, errors, headers, and
/// options validated at startup. Each host's own tests cover only that it uses them.
/// </summary>
public sealed class ServiceDefaultsTests
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // So that a failing dependency doesn't get a healthy process restarted.
    [Fact]
    public async Task Alive_WithADependencyFailing_ReportsHealthy()
    {
        await using var host = await ServiceDefaultsHost.StartAsync();
        using var client = host.CreateClient();

        using var response = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    [Fact]
    public async Task Health_WithADependencyFailing_ReportsUnhealthy()
    {
        await using var host = await ServiceDefaultsHost.StartAsync();
        using var client = host.CreateClient();

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("Unhealthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    [Fact]
    public async Task UnknownRoute_GetsANotFoundProblem()
    {
        await using var host = await ServiceDefaultsHost.StartAsync();
        using var client = host.CreateClient();

        using var response = await client.GetAsync("/no-such-route", CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("notFound", problem.GetProperty("code").GetString());
        Assert.False(string.IsNullOrWhiteSpace(problem.GetProperty("traceId").GetString()));
    }

    // In Development too, where ASP.NET Core would otherwise answer with the exception.
    [Theory]
    [InlineData("Development")]
    [InlineData("Production")]
    public async Task UnhandledException_GetsAnInternalErrorProblem_WithoutItsDetails(
        string environmentName
    )
    {
        await using var host = await ServiceDefaultsHost.StartAsync(environmentName);
        using var client = host.CreateClient();

        using var response = await client.GetAsync(
            ServiceDefaultsHost.ThrowingPath,
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync(CancellationToken);
        Assert.DoesNotContain(ServiceDefaultsHost.ExceptionMessage, body, StringComparison.Ordinal);
        Assert.DoesNotContain(nameof(InvalidOperationException), body, StringComparison.Ordinal);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("internalError", problem.GetProperty("code").GetString());
        Assert.False(string.IsNullOrWhiteSpace(problem.GetProperty("traceId").GetString()));
    }

    // In Development too, where ASP.NET Core throws what it can't bind, rather than
    // answering it.
    [Theory]
    [InlineData("Development")]
    [InlineData("Production")]
    public async Task RequestThatCantBeBound_GetsABadRequestProblem(string environmentName)
    {
        await using var host = await ServiceDefaultsHost.StartAsync(environmentName);
        using var client = host.CreateClient();

        using var response = await client.GetAsync(
            $"{ServiceDefaultsHost.FlagPath}?flag=maybe",
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.ReadProblemAsync(CancellationToken);
        Assert.Equal("badRequest", problem.GetProperty("code").GetString());
    }

    // An exception's response too, which the exception handler clears before it writes.
    [Theory]
    [InlineData("/alive")]
    [InlineData("/no-such-route")]
    [InlineData(ServiceDefaultsHost.ThrowingPath)]
    public async Task EveryResponse_CarriesRestrictiveSecurityHeaders(string path)
    {
        await using var host = await ServiceDefaultsHost.StartAsync();
        using var client = host.CreateClient();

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
        await using var host = await ServiceDefaultsHost.StartAsync("Production");
        using var client = host.CreateClient();

        using var response = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal(
            "max-age=31536000; includeSubDomains",
            Header(response, "Strict-Transport-Security")
        );
    }

    [Fact]
    public async Task MissingServiceName_FailsStartup_NamingTheOption()
    {
        var error = await Assert.ThrowsAsync<OptionsValidationException>(() =>
            ServiceDefaultsHost.StartAsync(serviceName: "")
        );

        Assert.Contains("OTEL_SERVICE_NAME", error.Message, StringComparison.Ordinal);
    }

    private static string? Header(HttpResponseMessage response, string name) =>
        response.Headers.TryGetValues(name, out var values)
        || response.Content.Headers.TryGetValues(name, out values)
            ? string.Join(", ", values)
            : null;
}
