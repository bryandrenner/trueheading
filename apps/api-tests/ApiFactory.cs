using System.Net.Http.Headers;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using OpenIddict.Abstractions;
using OpenIddict.Validation;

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
public sealed class ApiFactory : WebApplicationFactory<Program>
{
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
            .ConfigureTestServices(services =>
            {
                services.AddSingleton<TimeProvider>(new FakeTimeProvider(TestTokens.Now));
                services.Configure<OpenIddictValidationOptions>(validation =>
                    validation.Configuration = new OpenIddictConfiguration
                    {
                        Issuer = new Uri(TestTokens.Issuer),
                        SigningKeys = { TestTokens.SigningKey },
                    }
                );
            });
}
