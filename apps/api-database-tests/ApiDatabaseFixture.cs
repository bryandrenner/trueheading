using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Testcontainers.PostgreSql;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Runs PostgreSQL in a container, and hosts the API in memory against it, once for
/// each test that takes it as a field, so that a test can stop its own database.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests : IAsyncLifetime
/// {
///     private readonly ApiDatabaseFixture _database = new();
///
///     public ValueTask InitializeAsync() => _database.InitializeAsync();
///     public ValueTask DisposeAsync() => _database.DisposeAsync();
///
///     [Fact]
///     public async Task MyTest()
///     {
///         using var client = _database.CreateClient();
///         // ...
///     }
/// }
/// </code>
/// </example>
public sealed class ApiDatabaseFixture : IAsyncLifetime
{
    // Pinned by tag and digest, as the AppHost's is, so update them together.
    private const string PostgresImage =
        "docker.io/library/postgres:18.6@sha256:bd5dfa494a5a259704365813dbfa5fa6b3e69be7348d43b547f540c730478583";

    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder(PostgresImage).Build();

    private WebApplicationFactory<Program>? _api;

    private WebApplicationFactory<Program> Api =>
        _api ?? throw new InvalidOperationException("PostgreSQL hasn't started.");

    public async ValueTask InitializeAsync()
    {
        await _postgres.StartAsync(TestContext.Current.CancellationToken);

        var connectionString = _postgres.GetConnectionString();
        _api = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder
                .UseSetting("OTEL_SERVICE_NAME", "api-database-tests")
                .UseSetting("ConnectionStrings:database", connectionString)
                // Required, though nothing answers there. The component tests, in
                // `apps/api-tests`, cover access tokens.
                .UseSetting("Oidc:Authority", "https://auth.example.test")
        );
    }

    /// <summary>A client that calls the API, which connects to the database.</summary>
    public HttpClient CreateClient() => Api.CreateClient();

    /// <summary>Takes the database away from the API, as an outage would.</summary>
    public Task StopDatabaseAsync() => _postgres.StopAsync(TestContext.Current.CancellationToken);

    public async ValueTask DisposeAsync()
    {
        if (_api is not null)
        {
            await _api.DisposeAsync();
        }

        await _postgres.DisposeAsync();
    }
}
