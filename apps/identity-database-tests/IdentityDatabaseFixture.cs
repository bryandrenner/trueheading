using System.Text.Json;
using B2cStarter.IdentityStore;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using OpenIddict.EntityFrameworkCore.Models;
using Testcontainers.PostgreSql;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// Runs PostgreSQL in a container, migrated as the DB migrator would, and hosts the
/// identity host in memory against it, with one OIDC client registered, once for a test
/// class. Until the sign-in UI exists, a request signs in as an identity by naming its
/// ID in <see cref="TestSignIn.Header"/>.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(IdentityDatabaseFixture identity)
///     : IClassFixture&lt;IdentityDatabaseFixture&gt;
/// {
///     [Fact]
///     public async Task MyTest()
///     {
///         var identityId = await identity.CreateIdentityAsync("someone@example.test");
///         using var client = identity.CreateClient();
///         // ...
///     }
/// }
/// </code>
/// </example>
public sealed class IdentityDatabaseFixture : IAsyncLifetime
{
    public const string ClientId = "test-client";
    public const string ClientSecret = "a-test-client-secret";
    public const string RedirectUri = "https://client.example.test/callback";

    // Pinned by tag and digest, as the AppHost's is, so update them together.
    private const string PostgresImage =
        "docker.io/library/postgres:18.6@sha256:bd5dfa494a5a259704365813dbfa5fa6b3e69be7348d43b547f540c730478583";

    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder(PostgresImage).Build();

    private WebApplicationFactory<Program>? _identity;

    private WebApplicationFactory<Program> Identity =>
        _identity ?? throw new InvalidOperationException("PostgreSQL hasn't started.");

    public async ValueTask InitializeAsync()
    {
        await _postgres.StartAsync(TestContext.Current.CancellationToken);

        await using (var context = NewContext())
        {
            await context.Database.MigrateAsync(TestContext.Current.CancellationToken);
        }

        _identity = WithClientRedirectingTo(RedirectUri);
    }

    /// <summary>
    /// The identity host with its client registered with another redirect URI, as if
    /// its configuration changed between starts.
    /// </summary>
    public WebApplicationFactory<Program> WithClientRedirectingTo(string redirectUri) =>
        Configured(redirectUri)
            .WithWebHostBuilder(builder =>
                builder.ConfigureTestServices(services =>
                    services.Configure<AuthenticationOptions>(options =>
                        options.SchemeMap[IdentityConstants.ApplicationScheme].HandlerType =
                            typeof(TestSignIn)
                    )
                )
            );

    /// <summary>
    /// The identity host as it is, signing in through its own cookie, which no test can
    /// get until the sign-in UI exists.
    /// </summary>
    public WebApplicationFactory<Program> WithItsOwnSignIn() => Configured(RedirectUri);

    private WebApplicationFactory<Program> Configured(string redirectUri) =>
        new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder
                .UseSetting("OTEL_SERVICE_NAME", "identity-database-tests")
                .UseSetting("ConnectionStrings:identityDatabase", _postgres.GetConnectionString())
                .UseSetting($"OidcClients:{ClientId}:ClientSecret", ClientSecret)
                .UseSetting($"OidcClients:{ClientId}:RedirectUris:0", redirectUri)
                // Port 1 refuses a connection at once. No test here needs the sign-in UI.
                .UseSetting("ViteDevServer:Url", "http://127.0.0.1:1")
        );

    /// <summary>
    /// A client that calls the identity host, and doesn't follow redirects, so that a
    /// test can read where it was sent.
    /// </summary>
    public HttpClient CreateClient() =>
        Identity.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    /// <summary>Creates an identity with a proven email, and returns its ID.</summary>
    public async Task<Guid> CreateIdentityAsync(string email)
    {
        await using var scope = Identity.Services.CreateAsyncScope();
        var identities = scope.ServiceProvider.GetRequiredService<
            UserManager<IdentityUser<Guid>>
        >();
        var identity = new IdentityUser<Guid>
        {
            UserName = email,
            Email = email,
            EmailConfirmed = true,
        };
        var result = await identities.CreateAsync(identity);
        Assert.True(result.Succeeded, string.Join(" ", result.Errors.Select(e => e.Description)));

        return identity.Id;
    }

    /// <summary>Deletes an identity, as if its owner had deleted it.</summary>
    public async Task DeleteIdentityAsync(Guid id)
    {
        await using var scope = Identity.Services.CreateAsyncScope();
        var identities = scope.ServiceProvider.GetRequiredService<
            UserManager<IdentityUser<Guid>>
        >();
        var identity = await identities.FindByIdAsync(id.ToString());
        Assert.NotNull(identity);
        Assert.True((await identities.DeleteAsync(identity)).Succeeded);
    }

    /// <summary>The one OIDC client stored, failing if there's any other number.</summary>
    public async Task<OpenIddictEntityFrameworkCoreApplication<Guid>> SingleOidcClientAsync()
    {
        await using var context = NewContext();
        return Assert.Single(
            await context
                .Set<OpenIddictEntityFrameworkCoreApplication<Guid>>()
                .ToListAsync(TestContext.Current.CancellationToken)
        );
    }

    /// <summary>A stored OIDC client's redirect URIs, which OpenIddict keeps as a JSON array.</summary>
    public static string[] RedirectUris(OpenIddictEntityFrameworkCoreApplication<Guid> client) =>
        JsonSerializer.Deserialize<string[]>(client.RedirectUris ?? "[]") ?? [];

    /// <summary>A context on the database, as its owner, for checking what's stored.</summary>
    public IdentityStoreDbContext NewContext() =>
        new(
            new DbContextOptionsBuilder<IdentityStoreDbContext>()
                .UseNpgsql(_postgres.GetConnectionString())
                .Options
        );

    public async ValueTask DisposeAsync()
    {
        if (_identity is not null)
        {
            await _identity.DisposeAsync();
        }

        await _postgres.DisposeAsync();
    }
}
