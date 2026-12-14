using System.Net.Http.Headers;
using B2cStarter.Api.Joining;
using B2cStarter.HostTesting;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Time.Testing;

namespace B2cStarter.Api.Tests;

/// <summary>
/// Hosts the API in memory, with the settings that Aspire would give it, except that
/// nothing listens at its database's address, so that these tests start no container, and
/// it trusts <see cref="TestTokens"/>' key, rather than reading the identity host's
/// discovery, so that they need no identity host. Its clock stands still at
/// <see cref="TestTokens.Now"/>. A test that needs other settings or services derives a
/// factory from it with <c>WithWebHostBuilder</c>. A test that needs a real database goes
/// in <c>apps/api-database-tests</c>.
/// </summary>
/// <remarks>
/// The API's database tests compile this file too, and override only the database's
/// address, so a setting that the API comes to require is added here alone.
/// </remarks>
public sealed class ApiFactory : HostFactory<Program>
{
    public const string TermsUrl = "https://example.test/terms";
    public const string PrivacyPolicyUrl = "https://example.test/privacy";
    public const string HomepageUrl = "https://example.test";

    /// <summary>
    /// What joining asks, as the API reads it, so that a test accepts the versions of the
    /// terms and the privacy policy that its settings name.
    /// </summary>
    internal JoinOptions Join => Services.GetRequiredService<IOptions<JoinOptions>>().Value;

    /// <summary>
    /// A client that calls as a signed-in user, with an access token for the API, as a BFF
    /// attaches it.
    /// </summary>
    public HttpClient CreateSignedInClient(
        string subject = TestTokens.Subject,
        string? email = TestTokens.Email
    )
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            TestTokens.Issue(subject: subject, email: email)
        );

        return client;
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder
            .UseSetting("OTEL_SERVICE_NAME", "api-tests")
            // Port 1 refuses a connection at once, rather than timing out.
            .UseSetting(
                "ConnectionStrings:database",
                "Host=127.0.0.1;Port=1;Database=b2c_starter;Username=nobody"
            )
            .UseSetting("Oidc:Authority", TestTokens.Issuer)
            .UseSetting("Join:TermsUrl", TermsUrl)
            .UseSetting("Join:PrivacyPolicyUrl", PrivacyPolicyUrl)
            .UseSetting("Join:HomepageUrl", HomepageUrl)
            .ConfigureTestServices(services =>
            {
                services.AddSingleton<TimeProvider>(new FakeTimeProvider(TestTokens.Now));
                TestTokens.Trust(services);
            });
}
