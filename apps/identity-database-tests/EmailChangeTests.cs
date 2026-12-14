using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using B2cStarter.Identity.ChangeEmail;
using B2cStarter.Identity.SignIn;
using B2cStarter.Identity.Tests;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// Changing a signed-in identity's email, by proving the new address with the emailed
/// code, as a user does through the change-email page. Each test uses emails of its own.
/// </summary>
public sealed class EmailChangeTests(IdentityDatabaseFixture identity)
    : IClassFixture<IdentityDatabaseFixture>
{
    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(15);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Current_NamesTheSignedInIdentitysEmail()
    {
        using var browser = identity.CreateClient();
        await identity.SignInAsync(browser, "current@example.test");

        using var response = await browser.GetAsync(
            EmailChangeEndpoints.CurrentEmailPath,
            CancellationToken
        );

        response.EnsureSuccessStatusCode();
        Assert.Equal(
            "current@example.test",
            (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
                .GetProperty("email")
                .GetString()
        );
    }

    [Theory]
    [InlineData("""{}""")]
    [InlineData("""{ "email": "not an email" }""")]
    public async Task Request_WithoutAnEmailAddress_IsAValidationProblem(string body)
    {
        using var browser = await identity.SignedInAsync("invalid-request@example.test");
        using var content = new StringContent(body, Encoding.UTF8, "application/json");

        using var response = await browser.PostAsync(
            EmailChangeEndpoints.RequestPath,
            content,
            CancellationToken
        );

        var problem = await IdentityDatabaseFixture.AssertProblemAsync(response, "badRequest");
        Assert.True(problem.GetProperty("errors").TryGetProperty("email", out _));
    }

    [Fact]
    public async Task Code_ThatIsntSixDigits_IsAValidationProblem()
    {
        using var browser = await identity.SignedInAsync("invalid-code@example.test");

        using var response = await RedeemCodeAsync(browser, "12345");

        var problem = await IdentityDatabaseFixture.AssertProblemAsync(response, "badRequest");
        Assert.True(problem.GetProperty("errors").TryGetProperty("code", out _));
    }

    [Fact]
    public async Task Request_EmailsALinkToTheChangeEmailUi_AndASixDigitCode_ToTheNewAddress()
    {
        using var browser = await identity.SignedInAsync("emailed-old@example.test");

        using var response = await RequestAsync(browser, "emailed-new@example.test");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        var email = identity.Emails.LatestEmailChangeEmailTo("emailed-new@example.test");
        Assert.StartsWith(
            $"{IdentityFactory.PublicUrl}/change-email/link#",
            email.Link.ToString(),
            StringComparison.Ordinal
        );
        Assert.Matches("^[0-9]{6}$", email.Code);
        Assert.Equal(15, email.ExpiresInMinutes);
        // Only the sign-in email.
        Assert.Equal(1, identity.Emails.CountTo("emailed-old@example.test"));
    }

    // Binds the code to this browser, only on the email change endpoints, and only from
    // this site.
    [Fact]
    public async Task Request_SetsAStrictHttpOnlyCookie_ForTheEmailChangeEndpoints()
    {
        using var browser = await identity.SignedInAsync("cookie-old@example.test");

        using var response = await RequestAsync(browser, "cookie-new@example.test");

        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"));
        Assert.StartsWith("email_change_browser=", cookie, StringComparison.Ordinal);
        Assert.Contains("path=/api/email-change", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("max-age=900", cookie, StringComparison.OrdinalIgnoreCase);
    }

    // The same address, typed another way, is still the same address.
    [Fact]
    public async Task Request_ForTheCurrentEmail_TypedAnotherWay_IsRefusedAtOnce()
    {
        using var browser = await identity.SignedInAsync("same@example.test");

        using var response = await RequestAsync(browser, "  SAME@Example.test ");

        await IdentityDatabaseFixture.AssertProblemAsync(response, "currentEmail");
        Assert.Equal(1, identity.Emails.CountTo("same@example.test"));
    }

    // So that asking can't tell anyone whether an address has an account.
    [Fact]
    public async Task Request_ForATakenAndAFreeAddress_GetsTheSameResponse()
    {
        await identity.CreateIdentityAsync("taken-or-free-taken@example.test");
        using var browser = await identity.SignedInAsync("taken-or-free@example.test");

        using var taken = await RequestAsync(browser, "taken-or-free-taken@example.test");
        using var free = await RequestAsync(browser, "taken-or-free-free@example.test");

        Assert.Equal(HttpStatusCode.NoContent, taken.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, free.StatusCode);
        Assert.Equal(1, identity.Emails.CountTo("taken-or-free-taken@example.test"));
    }

    [Fact]
    public async Task Code_ChangesTheIdentitysEmail_AndItsUsername()
    {
        using var browser = identity.CreateClient();
        var identityId = await identity.SignInAsync(browser, "changing@example.test");
        await RequestAsync(browser, "Changed@Example.test");

        using var response = await RedeemCodeAsync(
            browser,
            identity.Emails.LatestEmailChangeCodeTo("Changed@Example.test")
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        await using var context = identity.NewContext();
        var changed = await context.Users.SingleAsync(
            user => user.Id == identityId,
            CancellationToken
        );
        Assert.Equal("Changed@Example.test", changed.Email);
        Assert.Equal("Changed@Example.test", changed.UserName);
        Assert.Equal("CHANGED@EXAMPLE.TEST", changed.NormalizedEmail);
        Assert.Equal("CHANGED@EXAMPLE.TEST", changed.NormalizedUserName);
        Assert.True(changed.EmailConfirmed);
        Assert.Null(await identity.IdentityIdAsync("changing@example.test"));
    }

    // So that its owner notices a change they didn't make.
    [Fact]
    public async Task Code_TellsTheOldAddress_WhichAddressAndWhen()
    {
        using var browser = await identity.SignedInAsync("told-old@example.test");

        await ChangeAsync(browser, "told-new@example.test");

        var notice = Assert.Single(identity.Emails.EmailChangedNoticesTo("told-old@example.test"));
        Assert.Equal("told-new@example.test", notice.NewEmail);
        Assert.Equal(identity.Clock.GetUtcNow(), notice.ChangedAt);
        Assert.Empty(identity.Emails.EmailChangedNoticesTo("told-new@example.test"));
    }

    [Fact]
    public async Task Code_WhenTheOldAddressIsntTold_StillChangesTheEmail()
    {
        using var browser = identity.CreateClient();
        var identityId = await identity.SignInAsync(browser, "untold-old@example.test");
        await RequestAsync(browser, "untold-new@example.test");
        var code = identity.Emails.LatestEmailChangeCodeTo("untold-new@example.test");
        identity.Emails.RefuseNext();

        using var response = await RedeemCodeAsync(browser, code);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(identityId, await identity.IdentityIdAsync("untold-new@example.test"));
        Assert.Empty(identity.Emails.EmailChangedNoticesTo("untold-old@example.test"));
        Assert.Contains(
            identity.Logs.GetSnapshot(),
            record =>
                record.Level == LogLevel.Warning
                && record.Message.Contains(
                    "Couldn't tell the old address",
                    StringComparison.Ordinal
                )
                && record.Message.Contains(identityId.ToString(), StringComparison.Ordinal)
        );
    }

    // Changing the email renews the security stamp, which the browser's cookie is
    // refreshed to carry, so that it stays signed in past its next validation.
    [Fact]
    public async Task Code_KeepsTheBrowserSignedIn()
    {
        using var browser = await identity.SignedInAsync("kept-old@example.test");
        await ChangeAsync(browser, "kept-new@example.test");
        identity.Clock.Advance(TimeSpan.FromMinutes(31));

        using var response = await browser.GetAsync(
            EmailChangeEndpoints.CurrentEmailPath,
            CancellationToken
        );

        response.EnsureSuccessStatusCode();
        Assert.Equal(
            "kept-new@example.test",
            (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
                .GetProperty("email")
                .GetString()
        );
    }

    // The new address is the identity's from now on, and the old one is anyone's.
    [Fact]
    public async Task SignIn_AfterTheChange_FindsTheIdentityByItsNewAddress_NotItsOld()
    {
        using var browser = identity.CreateClient();
        var identityId = await identity.SignInAsync(browser, "moved-old@example.test");
        await ChangeAsync(browser, "moved-new@example.test");

        using var withNew = identity.CreateClient();
        var newAddressIdentity = await identity.SignInAsync(withNew, "moved-new@example.test");
        using var withOld = identity.CreateClient();
        var oldAddressIdentity = await identity.SignInAsync(withOld, "moved-old@example.test");

        Assert.Equal(identityId, newAddressIdentity);
        Assert.NotEqual(identityId, oldAddressIdentity);
    }

    [Fact]
    public async Task Code_GivesBackTheLocalUrlToReturnTo()
    {
        using var browser = await identity.SignedInAsync("return-old@example.test");
        await RequestAsync(browser, "return-new@example.test", "/connect/authorize?client_id=x");

        using var response = await RedeemCodeAsync(
            browser,
            identity.Emails.LatestEmailChangeCodeTo("return-new@example.test")
        );

        Assert.Equal("/connect/authorize?client_id=x", await ReturnUrlAsync(response));
    }

    [Fact]
    public async Task Code_OfARequestToReturnElsewhere_GoesToTheSignedInPage()
    {
        using var browser = await identity.SignedInAsync("elsewhere-old@example.test");
        await RequestAsync(browser, "elsewhere-new@example.test", "https://attacker.example.test/");

        using var response = await RedeemCodeAsync(
            browser,
            identity.Emails.LatestEmailChangeCodeTo("elsewhere-new@example.test")
        );

        Assert.Equal("/signed-in", await ReturnUrlAsync(response));
    }

    // So that whoever reads the code, without the browser that asked, can't use it, even
    // signed in as the same identity.
    [Fact]
    public async Task Code_InAnotherBrowser_HasExpired()
    {
        using var asking = await identity.SignedInAsync("other-browser@example.test");
        await RequestAsync(asking, "other-browser-new@example.test");
        using var other = await identity.SignedInAsync("other-browser@example.test");

        using var response = await RedeemCodeAsync(
            other,
            identity.Emails.LatestEmailChangeCodeTo("other-browser-new@example.test")
        );

        await IdentityDatabaseFixture.AssertProblemAsync(response, "emailChangeExpired");
        Assert.NotNull(await identity.IdentityIdAsync("other-browser@example.test"));
    }

    [Fact]
    public async Task Code_WorksOnce()
    {
        using var browser = await identity.SignedInAsync("once-old@example.test");
        await RequestAsync(browser, "once-new@example.test");
        var code = identity.Emails.LatestEmailChangeCodeTo("once-new@example.test");
        using var first = await RedeemCodeAsync(browser, code);

        using var second = await RedeemCodeAsync(browser, code);

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        await IdentityDatabaseFixture.AssertProblemAsync(second, "emailChangeExpired");
    }

    [Fact]
    public async Task Code_After15Minutes_HasExpired()
    {
        using var browser = await identity.SignedInAsync("late-old@example.test");
        await RequestAsync(browser, "late-new@example.test");
        identity.Clock.Advance(Lifetime);

        using var response = await RedeemCodeAsync(
            browser,
            identity.Emails.LatestEmailChangeCodeTo("late-new@example.test")
        );

        await IdentityDatabaseFixture.AssertProblemAsync(response, "emailChangeExpired");
        Assert.NotNull(await identity.IdentityIdAsync("late-old@example.test"));
    }

    [Fact]
    public async Task WrongCode_FiveTimes_StopsTheCodeWorking()
    {
        using var browser = await identity.SignedInAsync("guessed-old@example.test");
        await RequestAsync(browser, "guessed-new@example.test");
        var code = identity.Emails.LatestEmailChangeCodeTo("guessed-new@example.test");
        var wrong = code == "000000" ? "000001" : "000000";
        for (var attempt = 1; attempt < 5; attempt++)
        {
            using var guess = await RedeemCodeAsync(browser, wrong);
            var problem = await IdentityDatabaseFixture.AssertProblemAsync(guess, "wrongCode");
            Assert.Equal(5 - attempt, problem.GetProperty("attemptsLeft").GetInt32());
        }

        using var fifth = await RedeemCodeAsync(browser, wrong);
        using var right = await RedeemCodeAsync(browser, code);

        await IdentityDatabaseFixture.AssertProblemAsync(fifth, "tooManyWrongCodes");
        await IdentityDatabaseFixture.AssertProblemAsync(right, "tooManyWrongCodes");
        Assert.NotNull(await identity.IdentityIdAsync("guessed-old@example.test"));
    }

    // Whichever address the newer request is for.
    [Fact]
    public async Task NewerRequest_StopsTheEarliersCodeWorking()
    {
        using var browser = await identity.SignedInAsync("superseded@example.test");
        await RequestAsync(browser, "superseded-first@example.test");
        var earlierCode = identity.Emails.LatestEmailChangeCodeTo("superseded-first@example.test");
        using var otherBrowser = await identity.SignedInAsync("superseded@example.test");
        await RequestAsync(otherBrowser, "superseded-second@example.test");

        using var earlier = await RedeemCodeAsync(browser, earlierCode);

        await IdentityDatabaseFixture.AssertProblemAsync(earlier, "emailChangeExpired");
        Assert.NotNull(await identity.IdentityIdAsync("superseded@example.test"));
    }

    // Only once it's proven, so that asking says nothing about whether it has an account.
    [Fact]
    public async Task Code_ForAnAddressAnotherIdentityHas_ChangesNothing()
    {
        var other = await identity.CreateIdentityAsync("taken-other@example.test");
        using var browser = identity.CreateClient();
        var own = await identity.SignInAsync(browser, "taken-own@example.test");
        await RequestAsync(browser, "Taken-Other@example.test");
        var code = identity.Emails.LatestEmailChangeCodeTo("Taken-Other@example.test");

        using var response = await RedeemCodeAsync(browser, code);
        using var again = await RedeemCodeAsync(browser, code);

        await IdentityDatabaseFixture.AssertProblemAsync(
            response,
            "emailTaken",
            HttpStatusCode.Conflict
        );
        await IdentityDatabaseFixture.AssertProblemAsync(again, "emailChangeExpired");
        Assert.Equal(own, await identity.IdentityIdAsync("taken-own@example.test"));
        Assert.Equal(other, await identity.IdentityIdAsync("taken-other@example.test"));
        Assert.Empty(identity.Emails.EmailChangedNoticesTo("taken-own@example.test"));
    }

    // The email that wasn't sent changes nothing, so the last one that was still works.
    [Fact]
    public async Task Request_WhenTheEmailIsntSent_IsAProblem_AndTheLastCodeStillWorks()
    {
        using var browser = await identity.SignedInAsync("unsent-old@example.test");
        await RequestAsync(browser, "unsent-new@example.test");
        var code = identity.Emails.LatestEmailChangeCodeTo("unsent-new@example.test");
        using var otherBrowser = await identity.SignedInAsync("unsent-old@example.test");
        identity.Emails.RefuseNext();

        using var refused = await RequestAsync(otherBrowser, "unsent-newer@example.test");
        using var redeemed = await RedeemCodeAsync(browser, code);

        await IdentityDatabaseFixture.AssertProblemAsync(
            refused,
            "emailNotSent",
            HttpStatusCode.ServiceUnavailable
        );
        Assert.Equal(HttpStatusCode.OK, redeemed.StatusCode);
    }

    [Fact]
    public async Task Address_SentItsLimit_IsSentNoMore()
    {
        await using var limited = identity.WithSettings(("SignIn:EmailsPerAddressPerDay", "2"));
        using var browser = limited.CreateClient();
        await identity.SignInAsync(browser, "limit-old@example.test");
        using var first = await RequestAsync(browser, "limit-new@example.test");
        using var second = await RequestAsync(browser, "limit-new@example.test");

        using var third = await RequestAsync(browser, "limit-new@example.test");

        Assert.Equal(HttpStatusCode.NoContent, second.StatusCode);
        await IdentityDatabaseFixture.AssertProblemAsync(
            third,
            "tooManyEmailChangeEmails",
            HttpStatusCode.TooManyRequests
        );
        Assert.NotNull(third.Headers.RetryAfter);
        Assert.Equal(2, identity.Emails.CountTo("limit-new@example.test"));
    }

    // Counted apart, so that a sign-in's emails don't use up a change's, nor the reverse.
    [Fact]
    public async Task Address_SentItsLimitOfSignInEmails_CanStillBeChangedTo()
    {
        await using var limited = identity.WithSettings(("SignIn:EmailsPerAddressPerDay", "1"));
        using var browser = limited.CreateClient();
        await identity.SignInAsync(browser, "apart-old@example.test");
        using (
            var signIn = await limited
                .CreateClient()
                .PostAsJsonAsync(
                    EmailSignInEndpoints.RequestPath,
                    new { email = "apart-new@example.test" },
                    CancellationToken
                )
        )
        {
            signIn.EnsureSuccessStatusCode();
        }

        using var response = await RequestAsync(browser, "apart-new@example.test");

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    // Counted apart from sign-ins', with the same limit.
    [Fact]
    public async Task Ip_OverItsLimit_IsRefused_WhateverTheAddress()
    {
        await using var limited = identity.WithSettings(("SignIn:RequestsPerIpPerHour", "2"));
        using var browser = limited.CreateClient();
        await identity.SignInAsync(browser, "ip-old@example.test");
        using var first = await RequestAsync(browser, "ip-1@example.test");
        using var second = await RequestAsync(browser, "ip-2@example.test");

        using var third = await RequestAsync(browser, "ip-3@example.test");

        Assert.Equal(HttpStatusCode.NoContent, second.StatusCode);
        await IdentityDatabaseFixture.AssertProblemAsync(
            third,
            "tooManyRequests",
            HttpStatusCode.TooManyRequests
        );
        Assert.Equal(0, identity.Emails.CountTo("ip-3@example.test"));
    }

    private async Task ChangeAsync(HttpClient browser, string email)
    {
        using var requested = await RequestAsync(browser, email);
        requested.EnsureSuccessStatusCode();
        using var changed = await RedeemCodeAsync(
            browser,
            identity.Emails.LatestEmailChangeCodeTo(email)
        );
        changed.EnsureSuccessStatusCode();
    }

    private static Task<HttpResponseMessage> RequestAsync(
        HttpClient browser,
        string email,
        string? returnUrl = null
    ) =>
        browser.PostAsJsonAsync(
            EmailChangeEndpoints.RequestPath,
            new { email, returnUrl },
            CancellationToken
        );

    private static Task<HttpResponseMessage> RedeemCodeAsync(HttpClient browser, string code) =>
        browser.PostAsJsonAsync(EmailChangeEndpoints.CodePath, new { code }, CancellationToken);

    private static async Task<string?> ReturnUrlAsync(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();

        return (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("returnUrl")
            .GetString();
    }
}
