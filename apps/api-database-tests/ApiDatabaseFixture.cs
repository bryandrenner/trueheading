using System.Net.Http.Headers;
using System.Net.Http.Json;
using B2cStarter.Api.Joining;
using B2cStarter.Api.Tests;
using B2cStarter.Database;
using B2cStarter.PostgresTesting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Testing;
using Microsoft.Extensions.Options;
using Npgsql;

namespace B2cStarter.Api.Database.Tests;

/// <summary>
/// A database of a test's own, cloned from <see cref="ApiDatabaseServer"/>'s, and the API,
/// hosted in memory against it, connecting as the API's role, so that row-level security
/// applies. Each test takes it as a field. The API is otherwise as
/// <see cref="ApiFactory"/> hosts it for the component tests, so it trusts
/// <see cref="TestTokens"/>' key, and its clock stands still at
/// <see cref="TestTokens.Now"/>.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(ApiDatabaseServer server) : IAsyncLifetime
/// {
///     private readonly ApiDatabaseFixture _database = new(server);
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
public sealed class ApiDatabaseFixture(ApiDatabaseServer server) : IAsyncLifetime
{
    private readonly ApiFactory _apiFactory = new();
    private WebApplicationFactory<Program>? _api;
    private ClonedDatabase? _database;

    /// <summary>What the API has logged, through any of its instances.</summary>
    public FakeLogCollector Logs { get; } = new();

    /// <summary>
    /// What joining asks, as the API reads it, so that a test accepts the versions of the
    /// terms and the privacy policy that its settings name.
    /// </summary>
    internal JoinOptions Join => Api.Services.GetRequiredService<IOptions<JoinOptions>>().Value;

    private WebApplicationFactory<Program> Api =>
        _api ?? throw new InvalidOperationException("The database hasn't been cloned.");

    private ClonedDatabase Database =>
        _database ?? throw new InvalidOperationException("The database hasn't been cloned.");

    public async ValueTask InitializeAsync()
    {
        _database = await server.CloneAsync();
        _api = WithSettings();
    }

    /// <summary>
    /// The API with other settings, against the same database, such as with a newer
    /// version of the terms.
    /// </summary>
    public WebApplicationFactory<Program> WithSettings(
        params (string Key, string Value)[] settings
    ) =>
        _apiFactory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("ConnectionStrings:database", ApiConnectionString);
            foreach (var (key, value) in settings)
            {
                builder.UseSetting(key, value);
            }

            builder.ConfigureTestServices(services =>
                services.AddLogging(logging => logging.AddProvider(new FakeLoggerProvider(Logs)))
            );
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
                termsVersion = Join.TermsVersion,
                privacyPolicyVersion = Join.PrivacyPolicyVersion,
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
    public ProductDbContext NewContext() => NewContext(Database.ConnectionString);

    /// <summary>A context on the database, as the API connects to it.</summary>
    public ProductDbContext NewApiContext() => NewContext(ApiConnectionString);

    private string ApiConnectionString =>
        new NpgsqlConnectionStringBuilder(Database.ConnectionString)
        {
            Username = ApiDatabaseServer.ApiRoleUsername,
            Password = server.ApiRolePassword,
        }.ConnectionString;

    private static ProductDbContext NewContext(string connectionString) =>
        new(new DbContextOptionsBuilder<ProductDbContext>().UseNpgsql(connectionString).Options);

    public async ValueTask DisposeAsync()
    {
        // Which also disposes the factories made from it.
        await _apiFactory.DisposeAsync();
        if (_database is not null)
        {
            await _database.DisposeAsync();
        }
    }
}
