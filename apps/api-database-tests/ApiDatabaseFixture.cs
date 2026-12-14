using System.Net.Http.Headers;
using System.Net.Http.Json;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using B2cStarter.DbMigrator;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Testing;
using Microsoft.Extensions.Time.Testing;
using Npgsql;
using Testcontainers.PostgreSql;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// Runs PostgreSQL in a container, migrated as the DB migrator would, with the API's role,
/// and hosts the API in memory against it, connecting as that role, so that row-level
/// security applies, once for each test that takes it as a field, so that a test can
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
    public const string HomepageUrl = "https://example.test";

    // As `appsettings.json` names them.
    private const string TermsVersion = "2026-11-17";
    private const string PrivacyPolicyVersion = "2026-11-17";

    // Pinned by tag and digest, as the AppHost's is, so update them together.
    private const string PostgresImage =
        "docker.io/library/postgres:18.6@sha256:bd5dfa494a5a259704365813dbfa5fa6b3e69be7348d43b547f540c730478583";

    private const string ApiRoleUsername = "b2c_starter_api";

    // With a password of its own, since a container may get the host port of one that's
    // gone. Their connection strings would otherwise be the same, and Npgsql would hand
    // this one a pooled connection to the other.
    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder(PostgresImage)
        .WithPassword(Guid.NewGuid().ToString("N"))
        .Build();

    // Generated, as the AppHost generates it, so that no password is in the repository.
    private readonly string _apiRolePassword = Guid.NewGuid().ToString("N");

    private WebApplicationFactory<Program>? _api;

    /// <summary>What the API has logged, through any of its instances.</summary>
    public FakeLogCollector Logs { get; } = new();

    private WebApplicationFactory<Program> Api =>
        _api ?? throw new InvalidOperationException("PostgreSQL hasn't started.");

    public async ValueTask InitializeAsync()
    {
        await _postgres.StartAsync(TestContext.Current.CancellationToken);

        await using (var context = NewContext())
        {
            await context.Database.MigrateAsync(TestContext.Current.CancellationToken);
            await DatabaseRole.EnsureAsync(
                context,
                ApiRoleUsername,
                _apiRolePassword,
                TestContext.Current.CancellationToken
            );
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
                .UseSetting("ConnectionStrings:database", ApiConnectionString)
                .UseSetting("Oidc:Authority", TestTokens.Issuer)
                .UseSetting("Join:TermsUrl", TermsUrl)
                .UseSetting("Join:PrivacyPolicyUrl", PrivacyPolicyUrl)
                .UseSetting("Join:HomepageUrl", HomepageUrl);
            foreach (var (key, value) in settings)
            {
                builder.UseSetting(key, value);
            }

            builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<TimeProvider>(new FakeTimeProvider(TestTokens.Now));
                services.AddLogging(logging => logging.AddProvider(new FakeLoggerProvider(Logs)));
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

    /// <summary>
    /// A client that calls as a user who has joined, so that they have a personal team.
    /// </summary>
    public async Task<HttpClient> CreateJoinedClientAsync(string subject = TestTokens.Subject)
    {
        var client = CreateSignedInClient(subject);
        using var joined = await client.PostAsJsonAsync(
            "/internal/join",
            new
            {
                displayName = subject,
                attestsMinimumAge = true,
                termsVersion = TermsVersion,
                privacyPolicyVersion = PrivacyPolicyVersion,
            },
            TestContext.Current.CancellationToken
        );
        joined.EnsureSuccessStatusCode();

        return client;
    }

    /// <summary>
    /// A context on the database, as its owner, to which row-level security doesn't
    /// apply, for arranging and checking what's stored.
    /// </summary>
    public ProductDbContext NewContext() => NewContext(_postgres.GetConnectionString());

    /// <summary>A context on the database, as the API connects to it.</summary>
    public ProductDbContext NewApiContext() => NewContext(ApiConnectionString);

    private string ApiConnectionString =>
        new NpgsqlConnectionStringBuilder(_postgres.GetConnectionString())
        {
            Username = ApiRoleUsername,
            Password = _apiRolePassword,
        }.ConnectionString;

    private static ProductDbContext NewContext(string connectionString) =>
        new(new DbContextOptionsBuilder<ProductDbContext>().UseNpgsql(connectionString).Options);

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
