using System.Net.Http.Headers;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Testcontainers.PostgreSql;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Runs PostgreSQL in a container, migrated as the DB migrator would, and hosts the API
/// in memory against it, once for each test that takes it as a field, so that a test can
/// stop its own database. As in the component tests, the API trusts
/// <see cref="TestTokens"/>' key, and its clock stands still at
/// <see cref="TestTokens.Now"/>.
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
///         using var client = _database.CreateSignedInClient();
///         // ...
///     }
/// }
/// </code>
/// </example>
public sealed class ApiDatabaseFixture : IAsyncLifetime
{
    public const string TermsUrl = "https://example.test/terms";
    public const string PrivacyPolicyUrl = "https://example.test/privacy";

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

        await using (var context = NewContext())
        {
            await context.Database.MigrateAsync(TestContext.Current.CancellationToken);
        }

        _api = WithSettings();
    }

    /// <summary>
    /// The API with other settings, against the same database, such as with a newer
    /// version of the terms.
    /// </summary>
    public WebApplicationFactory<Program> WithSettings(
        params (string Key, string Value)[] settings
    ) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
        {
            builder
                .UseSetting("OTEL_SERVICE_NAME", "api-database-tests")
                .UseSetting("ConnectionStrings:database", _postgres.GetConnectionString())
                .UseSetting("Oidc:Authority", TestTokens.Issuer)
                .UseSetting("Join:TermsUrl", TermsUrl)
                .UseSetting("Join:PrivacyPolicyUrl", PrivacyPolicyUrl);
            foreach (var (key, value) in settings)
            {
                builder.UseSetting(key, value);
            }

            builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<TimeProvider>(new FakeTimeProvider(TestTokens.Now));
                TestTokens.Trust(services);
            });
        });

    /// <summary>A client that calls the API, which connects to the database.</summary>
    public HttpClient CreateClient() => Api.CreateClient();

    /// <summary>
    /// A client that calls as a signed-in user, with an access token for the API, as a BFF
    /// attaches it.
    /// </summary>
    public HttpClient CreateSignedInClient(
        string subject = TestTokens.Subject,
        WebApplicationFactory<Program>? api = null
    )
    {
        var client = (api ?? Api).CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            TestTokens.Issue(subject: subject)
        );

        return client;
    }

    /// <summary>A context on the database, as its owner, for checking what's stored.</summary>
    public ProductDbContext NewContext() =>
        new(
            new DbContextOptionsBuilder<ProductDbContext>()
                .UseNpgsql(_postgres.GetConnectionString())
                .Options
        );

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
