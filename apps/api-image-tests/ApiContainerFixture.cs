using B2cStarter.AppHost;
using B2cStarter.ImageTesting;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Configurations;
using DotNet.Testcontainers.Containers;
using Testcontainers.PostgreSql;

namespace B2cStarter.Api.Image.Tests;

/// <summary>
/// Runs PostgreSQL once for a test class, as RDS does, with TLS on and a password
/// required, and the API's image against it, as <c>nx package api</c> built it for
/// <c>HEAD</c>, and removes both after its last test. The API's container gets only
/// the settings that the task definition in <c>apps/api/infra/service.tf</c> sets,
/// and its port is published on loopback.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(ApiContainerFixture api) : IClassFixture&lt;ApiContainerFixture&gt;
/// {
///     [Fact]
///     public async Task MyTest()
///     {
///         using var client = api.CreateHttpClient();
///         // ...
///     }
/// }
/// </code>
/// </example>
public sealed class ApiContainerFixture : IAsyncLifetime
{
    // ASP.NET Core's port in Microsoft's images, which set it through
    // `ASPNETCORE_HTTP_PORTS`.
    private const int ContainerPort = 8080;

    // These tests are of the image, rather than of the role that the API connects as,
    // which the DB migrator's image tests cover, so they use the image's own. The
    // password has what would break a connection string, if anything joined it into
    // one.
    private const string DatabaseUsername = "postgres";
    private const string DatabasePassword = "a;b=c d'e";

    // Long enough for a cold pull of PostgreSQL's image on a CI runner.
    private static readonly TimeSpan StartTimeout = TimeSpan.FromMinutes(2);

    private readonly PostgreSqlContainer _postgres;
    private readonly IContainer _api;

    public ApiContainerFixture()
    {
        // The image's default trusts a connection from inside its container, which is
        // where the API's comes from, so nothing would check a password. The certificate
        // is one that the image ships, which `SSL Mode=Require` accepts, as it does RDS's,
        // without checking who signed it.
        _postgres = new PostgreSqlBuilder(PinnedImages.Postgres)
            .WithPortBinding(ContainerPort, assignRandomHostPort: true)
            .WithCreateParameterModifier(DeployableImage.PublishOnLoopback)
            .WithUsername(DatabaseUsername)
            .WithPassword(DatabasePassword)
            .WithEnvironment("POSTGRES_INITDB_ARGS", "--auth-host=scram-sha-256 --auth-local=trust")
            .WithCommand("-c", "ssl=on")
            .WithCommand("-c", "ssl_cert_file=/etc/ssl/certs/ssl-cert-snakeoil.pem")
            .WithCommand("-c", "ssl_key_file=/etc/ssl/private/ssl-cert-snakeoil.key")
            .Build();

        // In PostgreSQL's network namespace, so that it needs no network of its own, and
        // no name resolution, which a runner may lack. So PostgreSQL's container publishes
        // the API's port.
        _api = DeployableImage
            .NewContainer("api")
            .WithCreateParameterModifier(parameters =>
                parameters.HostConfig!.NetworkMode = $"container:{_postgres.Id}"
            )
            .WithEnvironment("OTEL_SERVICE_NAME", "api")
            .WithEnvironment(
                "ConnectionStrings__database",
                "Host=localhost;Port=5432;Database=postgres;SSL Mode=Require;GSS Encryption Mode=Disable"
            )
            .WithEnvironment("PGUSER", DatabaseUsername)
            .WithEnvironment("PGPASSWORD", DatabasePassword)
            // Required, though nothing answers there. The API reads the identity host's
            // discovery only once a call carries an access token, which the component
            // tests cover.
            .WithEnvironment("Oidc__Authority", "https://auth.example.test")
            // Stand-ins for what only a deployment would supply, which the API needs to
            // start.
            .WithEnvironment("Join__TermsUrl", "https://example.test/terms")
            .WithEnvironment("Join__PrivacyPolicyUrl", "https://example.test/privacy")
            .WithEnvironment("Join__HomepageUrl", "https://example.test")
            .WithWaitStrategy(
                Wait.ForUnixContainer().AddCustomWaitStrategy(new UntilAlive(_postgres))
            )
            .Build();
    }

    public async ValueTask InitializeAsync()
    {
        await _postgres.StartOrExplainAsync(StartTimeout, TestContext.Current.CancellationToken);
        await _api.StartOrExplainAsync(StartTimeout, TestContext.Current.CancellationToken);
    }

    /// <summary>A client that calls the container's published port.</summary>
    public HttpClient CreateHttpClient() =>
        new()
        {
            BaseAddress = new UriBuilder(
                Uri.UriSchemeHttp,
                _postgres.Hostname,
                _postgres.GetMappedPublicPort(ContainerPort)
            ).Uri,
        };

    /// <summary>The user, by name or UID, of each process in the container.</summary>
    public Task<IReadOnlyList<string>> ProcessUsersAsync(CancellationToken cancellationToken) =>
        _api.ProcessUsersAsync(cancellationToken);

    /// <summary>All that the API has written so far.</summary>
    public Task<string> OutputAsync(CancellationToken cancellationToken) =>
        _api.OutputAsync(cancellationToken);

    public async ValueTask DisposeAsync()
    {
        await _api.DisposeAsync();
        await _postgres.DisposeAsync();
    }

    /// <summary>
    /// Waits for the API to answer at <c>/alive</c>, rather than <c>/health</c>, so that
    /// the tests see the health check's own answer.
    /// </summary>
    /// <param name="publisher">The container that publishes the API's port.</param>
    private sealed class UntilAlive(IContainer publisher) : IWaitUntil
    {
        private readonly HttpWaitStrategy _request = new HttpWaitStrategy()
            .ForPort(ContainerPort)
            .ForPath("/alive");

        public Task<bool> UntilAsync(IContainer container) => _request.UntilAsync(publisher);
    }
}
