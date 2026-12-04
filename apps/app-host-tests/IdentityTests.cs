using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace B2cStarter.AppHost.Tests;

/// <summary>
/// The identity host, as the AppHost runs it beside the other hosts, against the
/// identity database that the DB migrator created, in front of its sign-in UI's Vite dev
/// server, and sending its email to Mailpit.
/// </summary>
public sealed partial class IdentityTests(AppHostFixture appHost) : IClassFixture<AppHostFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Health_ReportsHealthy()
    {
        using var client = await appHost.CreateHttpClientAsync("identity", CancellationToken);

        using var response = await client.GetAsync("/health", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    [Fact]
    public async Task Discovery_NamesItsOwnEndpoints()
    {
        using var client = await appHost.CreateHttpClientAsync("identity", CancellationToken);

        var discovery = await client.GetFromJsonAsync<JsonElement>(
            "/.well-known/openid-configuration",
            CancellationToken
        );

        Assert.Equal(
            new Uri(client.BaseAddress!, "/connect/token"),
            new Uri(discovery.GetProperty("token_endpoint").GetString()!)
        );
    }

    // Vite's client is what makes hot reloading work, and it adds it only to a page
    // that came from the dev server.
    [Fact]
    public async Task SignIn_GetsThePageFromTheViteDevServer()
    {
        using var client = await appHost.CreateHttpClientAsync("identity", CancellationToken);

        using var response = await client.GetAsync("/sign-in", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.Content.ReadAsStringAsync(CancellationToken);
        Assert.Contains("/@vite/client", page);
        Assert.Contains("/src/main.tsx", page);
        Assert.Contains(
            "default-src 'none'",
            Assert.Single(response.Headers.GetValues("Content-Security-Policy"))
        );
    }

    // What the visitor reads, in the inbox that the AppHost runs: a link to the identity
    // host's sign-in UI, as the browser reaches it, and a code.
    [Fact]
    public async Task SignInEmail_ReachesMailpit_WithALinkAndACode()
    {
        using var identity = await appHost.CreateHttpClientAsync("identity", CancellationToken);
        using var mailpit = await appHost.CreateHttpClientAsync("mailpit", CancellationToken);

        using var response = await identity.PostAsJsonAsync(
            "/api/sign-in/email",
            new { email = "cross-host@example.test" },
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var found = await mailpit.GetFromJsonAsync<JsonElement>(
            $"/api/v1/search?query={Uri.EscapeDataString("to:\"cross-host@example.test\"")}",
            CancellationToken
        );
        var id = found.GetProperty("messages")[0].GetProperty("ID").GetString();
        var email = await mailpit.GetFromJsonAsync<JsonElement>(
            $"/api/v1/message/{id}",
            CancellationToken
        );
        Assert.Equal("Sign in to B2C Starter", email.GetProperty("Subject").GetString());
        Assert.Equal(
            "sign-in@b2c-starter.test",
            email.GetProperty("From").GetProperty("Address").GetString()
        );
        var text = email.GetProperty("Text").GetString()!;
        Assert.Matches(SignInLink(), text);
        Assert.Matches(Code(), text);
    }

    // Locally, Mailpit is the only inbox, and the demo users and the end-to-end tests sign
    // in as the same addresses many times a day, so the AppHost lifts the limit that
    // production keeps at 10.
    [Fact]
    public async Task SignInEmails_ToOneAddress_GoPastProductionsLimit()
    {
        using var identity = await appHost.CreateHttpClientAsync("identity", CancellationToken);

        for (var sent = 1; sent <= 11; sent++)
        {
            using var response = await identity.PostAsJsonAsync(
                "/api/sign-in/email",
                new { email = "often@example.test" },
                CancellationToken
            );

            Assert.True(
                response.StatusCode == HttpStatusCode.NoContent,
                $"Email {sent} was refused, with {(int)response.StatusCode}."
            );
        }
    }

    // Locally, every request comes from the workstation, and a run of the end-to-end tests
    // alone asks for more sign-in emails than production allows one IP in an hour, 20, so
    // the AppHost lifts that limit too.
    [Fact]
    public async Task SignInEmails_FromOneIp_GoPastProductionsLimit()
    {
        using var identity = await appHost.CreateHttpClientAsync("identity", CancellationToken);

        for (var sent = 1; sent <= 21; sent++)
        {
            using var response = await identity.PostAsJsonAsync(
                "/api/sign-in/email",
                new { email = $"busy-{sent}@example.test" },
                CancellationToken
            );

            Assert.True(
                response.StatusCode == HttpStatusCode.NoContent,
                $"Email {sent} was refused, with {(int)response.StatusCode}."
            );
        }
    }

    [GeneratedRegex(@"https://localhost:\d+/sign-in/link#[A-Za-z0-9_-]{43}")]
    private static partial Regex SignInLink();

    [GeneratedRegex(@"(?m)^\d{6}\r?$")]
    private static partial Regex Code();
}
