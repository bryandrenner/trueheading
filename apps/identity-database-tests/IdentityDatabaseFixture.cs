using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Email;
using B2cStarter.HostTesting;
using B2cStarter.Identity.SignIn;
using B2cStarter.Identity.Tests;
using B2cStarter.IdentityStore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Testing;
using Microsoft.Extensions.Time.Testing;
using OpenIddict.EntityFrameworkCore.Models;
using Testcontainers.PostgreSql;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// Runs PostgreSQL in a container, migrated as the DB migrator would, and hosts the
/// identity host in memory against it, with one OIDC client registered, once for a test
/// class. Its emails go to <see cref="Emails"/>, rather than to an SMTP server, its logs
/// to <see cref="Logs"/> too, and it reads the time from <see cref="Clock"/>, which a test
/// can advance. The identity host is otherwise as <see cref="IdentityFactory"/> hosts it
/// for the component tests.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(IdentityDatabaseFixture identity)
///     : IClassFixture&lt;IdentityDatabaseFixture&gt;
/// {
///     [Fact]
///     public async Task MyTest()
///     {
///         using var browser = identity.CreateClient();
///         var identityId = await identity.SignInAsync(browser, "someone@example.test");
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
    public const string PostSignOutRedirectUri = "https://client.example.test/signed-out";

    // Pinned by tag and digest, as the AppHost's is, so update them together.
    private const string PostgresImage =
        "docker.io/library/postgres:18.6@sha256:bd5dfa494a5a259704365813dbfa5fa6b3e69be7348d43b547f540c730478583";

    // With a password of its own, since a container may get the host port of one that's
    // gone. Their connection strings would otherwise be the same, and Npgsql would hand
    // this one a pooled connection to the other.
    private readonly PostgreSqlContainer _postgres = new PostgreSqlBuilder(PostgresImage)
        .WithPassword(Guid.NewGuid().ToString("N"))
        .Build();

    private readonly IdentityFactory _identityFactory = new();
    private WebApplicationFactory<Program>? _identity;

    /// <summary>Each email that the identity host has sent.</summary>
    public SentEmails Emails { get; } = new();

    /// <summary>
    /// The identity host's clock, which starts at the real time, so that what reads
    /// another clock, such as a library's, agrees with it, until a test advances it.
    /// </summary>
#pragma warning disable RS0030 // Only to start the fake clock where the real one is.
    public FakeTimeProvider Clock { get; } = new(TimeProvider.System.GetUtcNow());
#pragma warning restore RS0030

    /// <summary>What the identity host has logged, through any of its instances.</summary>
    public FakeLogCollector Logs { get; } = new();

    private WebApplicationFactory<Program> Identity =>
        _identity ?? throw new InvalidOperationException("PostgreSQL hasn't started.");

    public async ValueTask InitializeAsync()
    {
        await _postgres.StartAsync(TestContext.Current.CancellationToken);

        await using (var context = NewContext())
        {
            await context.Database.MigrateAsync(TestContext.Current.CancellationToken);
        }

        _identity = WithSettings();
    }

    /// <summary>
    /// The identity host with its client registered with another redirect URI, as if
    /// its configuration changed between starts.
    /// </summary>
    public WebApplicationFactory<Program> WithClientRedirectingTo(string redirectUri) =>
        WithSettings(($"OidcClients:{ClientId}:RedirectUris:0", redirectUri));

    /// <summary>The identity host with other settings, such as lower limits.</summary>
    public WebApplicationFactory<Program> WithSettings(
        params (string Key, string Value)[] settings
    ) =>
        _identityFactory.WithWebHostBuilder(builder =>
        {
            builder
                .UseSetting("ConnectionStrings:identityDatabase", _postgres.GetConnectionString())
                .UseSetting($"OidcClients:{ClientId}:ClientSecret", ClientSecret)
                .UseSetting($"OidcClients:{ClientId}:RedirectUris:0", RedirectUri)
                .UseSetting(
                    $"OidcClients:{ClientId}:PostSignOutRedirectUris:0",
                    PostSignOutRedirectUri
                )
                // Every test's requests come from the same address, as far as it knows.
                .UseSetting("SignIn:RequestsPerIpPerHour", "100000");
            foreach (var (key, value) in settings)
            {
                builder.UseSetting(key, value);
            }

            builder.ConfigureTestServices(services =>
            {
                services.AddSingleton<IEmailSender>(Emails);
                services.AddSingleton<TimeProvider>(Clock);
                services.AddLogging(logging => logging.AddProvider(new FakeLoggerProvider(Logs)));
            });
        });

    /// <summary>
    /// A client that calls the identity host as a browser would, keeping its cookies,
    /// and doesn't follow redirects, so that a test can read where it was sent.
    /// </summary>
    public HttpClient CreateClient() =>
        Identity.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    /// <summary>
    /// Signs the browser in, as a visitor does, with the code from the email, and
    /// returns the ID of the email's identity, which this creates if the email is new.
    /// </summary>
    public async Task<Guid> SignInAsync(HttpClient browser, string email)
    {
        using var requested = await browser.PostAsJsonAsync(
            EmailSignInEndpoints.RequestPath,
            new { email },
            TestContext.Current.CancellationToken
        );
        requested.EnsureSuccessStatusCode();
        using var signedIn = await browser.PostAsJsonAsync(
            EmailSignInEndpoints.CodePath,
            new { code = Emails.LatestSignInEmailTo(email).Code },
            TestContext.Current.CancellationToken
        );
        signedIn.EnsureSuccessStatusCode();

        return await IdentityIdAsync(email)
            ?? throw new InvalidOperationException($"Signing in as {email} created no identity.");
    }

    /// <summary>
    /// A client, as <see cref="CreateClient"/> makes it, whose browser is signed in with
    /// the email.
    /// </summary>
    public async Task<HttpClient> SignedInAsync(string email)
    {
        var browser = CreateClient();
        await SignInAsync(browser, email);

        return browser;
    }

    /// <summary>
    /// Asserts that the identity host refused a request with the code, and returns the
    /// problem, for what else it says.
    /// </summary>
    public static async Task<JsonElement> AssertProblemAsync(
        HttpResponseMessage response,
        string code,
        HttpStatusCode status = HttpStatusCode.BadRequest
    )
    {
        Assert.Equal(status, response.StatusCode);
        var problem = await response.ReadProblemAsync(TestContext.Current.CancellationToken);
        Assert.Equal(code, problem.GetProperty("code").GetString());

        return problem;
    }

    /// <summary>The ID of the email's identity, if it has one.</summary>
    public async Task<Guid?> IdentityIdAsync(string email)
    {
        await using var scope = Identity.Services.CreateAsyncScope();
        var identities = scope.ServiceProvider.GetRequiredService<
            UserManager<IdentityUser<Guid>>
        >();

        return (await identities.FindByEmailAsync(email))?.Id;
    }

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
        // Which also disposes the factories made from it.
        await _identityFactory.DisposeAsync();
        await _postgres.DisposeAsync();
    }
}
