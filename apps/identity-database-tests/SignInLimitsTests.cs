using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Identity.SignIn;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// The limits on sign-in emails, so that the form can't flood an inbox, and one IP
/// address can't send many.
/// </summary>
public sealed class SignInLimitsTests(IdentityDatabaseFixture identity)
    : IClassFixture<IdentityDatabaseFixture>
{
    private const int EmailsPerAddressPerDay = 10;

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Address_SentItsLimit_IsSentNoMore_UntilADayHasPassed()
    {
        using var browser = identity.CreateClient();
        for (var sent = 0; sent < EmailsPerAddressPerDay; sent++)
        {
            identity.Clock.Advance(TimeSpan.FromMinutes(1));
            using var allowed = await RequestAsync(browser, "flooded@example.test");
            allowed.EnsureSuccessStatusCode();
        }

        // The first was sent 10 minutes ago, so there's room again in a day, less that.
        identity.Clock.Advance(TimeSpan.FromMinutes(1));
        using var refused = await RequestAsync(browser, "flooded@example.test");
        identity.Clock.Advance(TimeSpan.FromDays(1) - TimeSpan.FromMinutes(10));
        using var later = await RequestAsync(browser, "flooded@example.test");

        Assert.Equal(HttpStatusCode.TooManyRequests, refused.StatusCode);
        Assert.Equal("tooManySignInEmails", await CodeAsync(refused));
        Assert.Equal(
            TimeSpan.FromDays(1) - TimeSpan.FromMinutes(10),
            refused.Headers.RetryAfter?.Delta
        );
        Assert.Equal(EmailsPerAddressPerDay + 1, identity.Emails.CountTo("flooded@example.test"));
        Assert.Equal(HttpStatusCode.NoContent, later.StatusCode);
    }

    // However it's cased, it's one inbox.
    [Fact]
    public async Task Address_CountsItsEmails_IgnoringCase()
    {
        using var browser = identity.CreateClient();
        for (var sent = 0; sent < EmailsPerAddressPerDay; sent++)
        {
            using var allowed = await RequestAsync(
                browser,
                sent % 2 == 0 ? "cased@example.test" : "CASED@example.test"
            );
            allowed.EnsureSuccessStatusCode();
        }

        using var refused = await RequestAsync(browser, "Cased@Example.test");

        Assert.Equal(HttpStatusCode.TooManyRequests, refused.StatusCode);
    }

    [Fact]
    public async Task Ip_OverItsLimit_IsRefused_WhateverTheAddress()
    {
        await using var limited = identity.WithSettings(("SignIn:RequestsPerIpPerHour", "2"));
        using var browser = limited.CreateClient();
        using var first = await RequestAsync(browser, "ip-1@example.test");
        using var second = await RequestAsync(browser, "ip-2@example.test");

        using var third = await RequestAsync(browser, "ip-3@example.test");

        Assert.Equal(HttpStatusCode.NoContent, second.StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, third.StatusCode);
        Assert.Equal("tooManyRequests", await CodeAsync(third));
        Assert.NotNull(third.Headers.RetryAfter);
        Assert.Equal(0, identity.Emails.CountTo("ip-3@example.test"));
    }

    private static Task<HttpResponseMessage> RequestAsync(HttpClient browser, string email) =>
        browser.PostAsJsonAsync(EmailSignInEndpoints.RequestPath, new { email }, CancellationToken);

    private static async Task<string?> CodeAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("code")
            .GetString();
}
