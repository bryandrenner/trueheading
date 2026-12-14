using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using B2cStarter.Identity.ChangeEmail;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// Changing a signed-in identity's email by opening the emailed link, in the browser that
/// asked or in another, and the asking browser learning of it by checking the change's
/// status, as the change-email page does. Each test uses emails of its own.
/// </summary>
public sealed class EmailChangeLinkTests(IdentityDatabaseFixture identity)
    : IClassFixture<IdentityDatabaseFixture>
{
    private const string ReturnUrl = "/connect/authorize?client_id=x";

    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(15);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // So that reading the table changes no one's email.
    [Fact]
    public async Task Request_KeepsOnlyAHashOfTheLinksToken()
    {
        using var browser = await identity.SignedInAsync("link-hashed-old@example.test");
        await RequestAsync(browser, "link-hashed-new@example.test");

        await using var context = identity.NewContext();
        var stored = await context.PendingEmailChanges.SingleAsync(
            change => change.Email == "link-hashed-new@example.test",
            CancellationToken
        );

        Assert.Equal(
            SHA256.HashData(Encoding.UTF8.GetBytes(LinkTokenTo("link-hashed-new@example.test"))),
            stored.LinkTokenHash
        );
    }

    // So that the link's page can ask its owner to confirm, and an email scanner that
    // opens the link first doesn't use it up. Whoever has the link may see the address
    // it was sent to, but not the identity's current one.
    [Fact]
    public async Task LinkEmail_NamesTheNewAddress_WithoutUsingTheLink()
    {
        using var asking = await identity.SignedInAsync("inspected-old@example.test");
        await RequestAsync(asking, "Inspected-New@example.test");
        var token = LinkTokenTo("Inspected-New@example.test");
        using var opening = identity.CreateClient();

        using var inspected = await PostAsync(
            opening,
            EmailChangeEndpoints.LinkEmailPath,
            new { token }
        );
        using var redeemed = await RedeemLinkAsync(opening, token);

        Assert.Equal(HttpStatusCode.OK, inspected.StatusCode);
        Assert.Equal("Inspected-New@example.test", await PropertyAsync(inspected, "email"));
        Assert.Equal(HttpStatusCode.OK, redeemed.StatusCode);
    }

    [Fact]
    public async Task Link_InTheBrowserThatAsked_ChangesTheEmail_AndGoesWhereItWasAskedToReturnTo()
    {
        using var browser = identity.CreateClient();
        var identityId = await identity.SignInAsync(browser, "asked-old@example.test");
        await RequestAsync(browser, "asked-new@example.test", ReturnUrl);

        using var response = await RedeemLinkAsync(browser, LinkTokenTo("asked-new@example.test"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("asked-new@example.test", await PropertyAsync(response, "email"));
        Assert.Equal(ReturnUrl, await PropertyAsync(response, "returnUrl"));
        Assert.Equal(identityId, await identity.IdentityIdAsync("asked-new@example.test"));
        Assert.Null(await identity.IdentityIdAsync("asked-old@example.test"));
    }

    // Changing the email renews the security stamp, which the browser's cookie is
    // refreshed to carry, so that it stays signed in past its next validation.
    [Fact]
    public async Task Link_InTheBrowserThatAsked_KeepsItSignedIn()
    {
        using var browser = await identity.SignedInAsync("asked-kept-old@example.test");
        await RequestAsync(browser, "asked-kept-new@example.test");
        using var redeemed = await RedeemLinkAsync(
            browser,
            LinkTokenTo("asked-kept-new@example.test")
        );
        identity.Clock.Advance(TimeSpan.FromMinutes(31));

        Assert.Equal("asked-kept-new@example.test", await CurrentEmailAsync(browser));
    }

    // It makes the change, and says so, but signs no one in: the browser that asked
    // carries on.
    [Fact]
    public async Task Link_InAnotherBrowser_ChangesTheEmail_WithoutSigningItIn()
    {
        using var asking = identity.CreateClient();
        var identityId = await identity.SignInAsync(asking, "elsewhere-old@example.test");
        await RequestAsync(asking, "elsewhere-new@example.test", ReturnUrl);
        using var opening = identity.CreateClient();

        using var response = await RedeemLinkAsync(
            opening,
            LinkTokenTo("elsewhere-new@example.test")
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("elsewhere-new@example.test", await PropertyAsync(response, "email"));
        Assert.Null(await PropertyAsync(response, "returnUrl"));
        Assert.Equal(identityId, await identity.IdentityIdAsync("elsewhere-new@example.test"));
        using var current = await opening.GetAsync(
            EmailChangeEndpoints.CurrentEmailPath,
            CancellationToken
        );
        await IdentityDatabaseFixture.AssertProblemAsync(
            current,
            "signedOut",
            HttpStatusCode.Unauthorized
        );
    }

    // Whichever browser opens it, as the code does.
    [Fact]
    public async Task Link_InAnotherBrowser_TellsTheOldAddress()
    {
        using var asking = await identity.SignedInAsync("link-told-old@example.test");
        await RequestAsync(asking, "link-told-new@example.test");

        using var response = await RedeemLinkAsync(
            identity.CreateClient(),
            LinkTokenTo("link-told-new@example.test")
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var notice = Assert.Single(
            identity.Emails.EmailChangedNoticesTo("link-told-old@example.test")
        );
        Assert.Equal("link-told-new@example.test", notice.NewEmail);
        Assert.Equal(identity.Clock.GetUtcNow(), notice.ChangedAt);
    }

    // Another browser signed in as the same identity keeps its sign-in, as the asking one
    // does, but carries on no request.
    [Fact]
    public async Task Link_InAnotherBrowserSignedInAsTheSameIdentity_KeepsItSignedIn()
    {
        using var asking = await identity.SignedInAsync("same-identity@example.test");
        await RequestAsync(asking, "same-identity-new@example.test", ReturnUrl);
        using var opening = await identity.SignedInAsync("same-identity@example.test");

        using var response = await RedeemLinkAsync(
            opening,
            LinkTokenTo("same-identity-new@example.test")
        );
        identity.Clock.Advance(TimeSpan.FromMinutes(31));

        Assert.Null(await PropertyAsync(response, "returnUrl"));
        Assert.Equal("same-identity-new@example.test", await CurrentEmailAsync(opening));
    }

    [Fact]
    public async Task Link_WorksOnce()
    {
        using var browser = await identity.SignedInAsync("link-once-old@example.test");
        await RequestAsync(browser, "link-once-new@example.test");
        var token = LinkTokenTo("link-once-new@example.test");
        using var first = await RedeemLinkAsync(browser, token);

        using var second = await RedeemLinkAsync(identity.CreateClient(), token);
        using var inspected = await PostAsync(
            browser,
            EmailChangeEndpoints.LinkEmailPath,
            new { token }
        );

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        await IdentityDatabaseFixture.AssertProblemAsync(second, "emailChangeExpired");
        await IdentityDatabaseFixture.AssertProblemAsync(inspected, "emailChangeExpired");
    }

    // Nor, once the link has, does the code.
    [Fact]
    public async Task Code_AfterTheLink_HasExpired()
    {
        using var browser = await identity.SignedInAsync("link-then-code-old@example.test");
        await RequestAsync(browser, "link-then-code-new@example.test");
        using var linked = await RedeemLinkAsync(
            identity.CreateClient(),
            LinkTokenTo("link-then-code-new@example.test")
        );

        using var response = await browser.PostAsJsonAsync(
            EmailChangeEndpoints.CodePath,
            new
            {
                code = identity.Emails.LatestEmailChangeCodeTo("link-then-code-new@example.test"),
            },
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.OK, linked.StatusCode);
        await IdentityDatabaseFixture.AssertProblemAsync(response, "emailChangeExpired");
    }

    [Fact]
    public async Task Link_After15Minutes_HasExpired()
    {
        using var browser = await identity.SignedInAsync("link-late-old@example.test");
        await RequestAsync(browser, "link-late-new@example.test");
        identity.Clock.Advance(Lifetime);

        using var response = await RedeemLinkAsync(
            browser,
            LinkTokenTo("link-late-new@example.test")
        );

        await IdentityDatabaseFixture.AssertProblemAsync(response, "emailChangeExpired");
        Assert.NotNull(await identity.IdentityIdAsync("link-late-old@example.test"));
    }

    [Fact]
    public async Task UnknownLink_HasExpired()
    {
        using var browser = identity.CreateClient();

        using var response = await RedeemLinkAsync(browser, "not-a-token-anyone-was-sent");

        await IdentityDatabaseFixture.AssertProblemAsync(response, "emailChangeExpired");
    }

    [Fact]
    public async Task Link_WithoutAToken_IsAValidationProblem()
    {
        using var browser = identity.CreateClient();

        using var response = await PostAsync(browser, EmailChangeEndpoints.LinkPath, new { });

        var problem = await IdentityDatabaseFixture.AssertProblemAsync(response, "badRequest");
        Assert.True(problem.GetProperty("errors").TryGetProperty("token", out _));
    }

    [Fact]
    public async Task NewerRequest_StopsTheEarliersLinkWorking()
    {
        using var browser = await identity.SignedInAsync("link-superseded@example.test");
        await RequestAsync(browser, "link-superseded-first@example.test");
        var earlierToken = LinkTokenTo("link-superseded-first@example.test");
        await RequestAsync(browser, "link-superseded-second@example.test");

        using var earlier = await RedeemLinkAsync(browser, earlierToken);

        await IdentityDatabaseFixture.AssertProblemAsync(earlier, "emailChangeExpired");
        Assert.NotNull(await identity.IdentityIdAsync("link-superseded@example.test"));
    }

    // Only once it's proven, so that asking says nothing about whether it has an account.
    [Fact]
    public async Task Link_ForAnAddressAnotherIdentityHas_ChangesNothing()
    {
        var other = await identity.CreateIdentityAsync("link-taken-other@example.test");
        using var browser = identity.CreateClient();
        var own = await identity.SignInAsync(browser, "link-taken-own@example.test");
        await RequestAsync(browser, "Link-Taken-Other@example.test");
        var token = LinkTokenTo("Link-Taken-Other@example.test");

        using var response = await RedeemLinkAsync(identity.CreateClient(), token);
        using var again = await RedeemLinkAsync(identity.CreateClient(), token);

        await IdentityDatabaseFixture.AssertProblemAsync(
            response,
            "emailTaken",
            HttpStatusCode.Conflict
        );
        await IdentityDatabaseFixture.AssertProblemAsync(again, "emailChangeExpired");
        Assert.Equal(own, await identity.IdentityIdAsync("link-taken-own@example.test"));
        Assert.Equal(other, await identity.IdentityIdAsync("link-taken-other@example.test"));
    }

    [Fact]
    public async Task Status_BeforeTheChange_IsPending()
    {
        using var browser = await identity.SignedInAsync("status-pending-old@example.test");
        await RequestAsync(browser, "status-pending-new@example.test");

        using var response = await CheckAsync(browser);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("pending", await PropertyAsync(response, "status"));
    }

    // The first check to see the change carries on the request, and any other, such as
    // from another tab, says it's been carried on, so that the request completes once.
    [Fact]
    public async Task Status_AfterTheLinkInAnotherBrowser_IsChanged_ThenContinuedElsewhere()
    {
        using var asking = await identity.SignedInAsync("status-changed-old@example.test");
        await RequestAsync(asking, "status-changed-new@example.test", ReturnUrl);
        using var linked = await RedeemLinkAsync(
            identity.CreateClient(),
            LinkTokenTo("status-changed-new@example.test")
        );

        using var first = await CheckAsync(asking);
        using var second = await CheckAsync(asking);

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal("changed", await PropertyAsync(first, "status"));
        Assert.Equal(ReturnUrl, await PropertyAsync(first, "returnUrl"));
        Assert.Equal("continuedElsewhere", await PropertyAsync(second, "status"));
        Assert.Equal("status-changed-new@example.test", await PropertyAsync(second, "email"));
    }

    [Fact]
    public async Task Status_AfterTheLinkInAnotherBrowser_KeepsTheBrowserThatAskedSignedIn()
    {
        using var asking = await identity.SignedInAsync("status-kept-old@example.test");
        await RequestAsync(asking, "status-kept-new@example.test");
        using var linked = await RedeemLinkAsync(
            identity.CreateClient(),
            LinkTokenTo("status-kept-new@example.test")
        );

        using var checkedStatus = await CheckAsync(asking);
        identity.Clock.Advance(TimeSpan.FromMinutes(31));

        Assert.Equal("changed", await PropertyAsync(checkedStatus, "status"));
        Assert.Equal("status-kept-new@example.test", await CurrentEmailAsync(asking));
    }

    // Another tab of the same browser opened the link, and carried on the request.
    [Fact]
    public async Task Status_AfterTheLinkInTheBrowserThatAsked_IsContinuedElsewhere()
    {
        using var browser = await identity.SignedInAsync("status-same-old@example.test");
        await RequestAsync(browser, "status-same-new@example.test", ReturnUrl);
        using var linked = await RedeemLinkAsync(
            browser,
            LinkTokenTo("status-same-new@example.test")
        );

        using var response = await CheckAsync(browser);

        Assert.Equal(ReturnUrl, await PropertyAsync(linked, "returnUrl"));
        Assert.Equal("continuedElsewhere", await PropertyAsync(response, "status"));
        Assert.Equal("status-same-new@example.test", await PropertyAsync(response, "email"));
    }

    [Fact]
    public async Task Status_AfterTheCode_IsContinuedElsewhere()
    {
        using var browser = await identity.SignedInAsync("status-code-old@example.test");
        await RequestAsync(browser, "status-code-new@example.test");
        using var redeemed = await browser.PostAsJsonAsync(
            EmailChangeEndpoints.CodePath,
            new { code = identity.Emails.LatestEmailChangeCodeTo("status-code-new@example.test") },
            CancellationToken
        );

        using var response = await CheckAsync(browser);

        Assert.Equal(HttpStatusCode.OK, redeemed.StatusCode);
        Assert.Equal("continuedElsewhere", await PropertyAsync(response, "status"));
    }

    [Fact]
    public async Task Status_AfterALinkForAnAddressAnotherIdentityHas_IsEmailTaken()
    {
        await identity.CreateIdentityAsync("status-taken-other@example.test");
        using var browser = await identity.SignedInAsync("status-taken-own@example.test");
        await RequestAsync(browser, "status-taken-other@example.test");
        using var linked = await RedeemLinkAsync(
            identity.CreateClient(),
            LinkTokenTo("status-taken-other@example.test")
        );

        using var response = await CheckAsync(browser);

        await IdentityDatabaseFixture.AssertProblemAsync(
            response,
            "emailTaken",
            HttpStatusCode.Conflict
        );
    }

    [Fact]
    public async Task Status_InABrowserThatDidntAsk_HasExpired()
    {
        using var asking = await identity.SignedInAsync("status-other-browser@example.test");
        await RequestAsync(asking, "status-other-browser-new@example.test");
        using var other = await identity.SignedInAsync("status-other-browser@example.test");

        using var response = await CheckAsync(other);

        await IdentityDatabaseFixture.AssertProblemAsync(response, "emailChangeExpired");
    }

    // Another identity signed in to this browser since it asked is as good as a browser
    // that never asked.
    [Fact]
    public async Task Status_SignedInAsAnotherIdentitySinceAsking_HasExpired()
    {
        using var browser = await identity.SignedInAsync("status-switched-first@example.test");
        await RequestAsync(browser, "status-switched-new@example.test");
        await identity.SignInAsync(browser, "status-switched-second@example.test");

        using var response = await CheckAsync(browser);

        await IdentityDatabaseFixture.AssertProblemAsync(response, "emailChangeExpired");
    }

    [Fact]
    public async Task Status_After15Minutes_HasExpired()
    {
        using var browser = await identity.SignedInAsync("status-late-old@example.test");
        await RequestAsync(browser, "status-late-new@example.test");
        identity.Clock.Advance(Lifetime);

        using var response = await CheckAsync(browser);

        await IdentityDatabaseFixture.AssertProblemAsync(response, "emailChangeExpired");
    }

    private string LinkTokenTo(string address) =>
        identity.Emails.LatestEmailChangeLinkTokenTo(address);

    private static async Task RequestAsync(
        HttpClient browser,
        string email,
        string? returnUrl = null
    )
    {
        using var response = await browser.PostAsJsonAsync(
            EmailChangeEndpoints.RequestPath,
            new { email, returnUrl },
            CancellationToken
        );
        response.EnsureSuccessStatusCode();
    }

    private static Task<HttpResponseMessage> RedeemLinkAsync(HttpClient browser, string token) =>
        PostAsync(browser, EmailChangeEndpoints.LinkPath, new { token });

    private static Task<HttpResponseMessage> CheckAsync(HttpClient browser) =>
        PostAsync(browser, EmailChangeEndpoints.StatusPath, new { });

    private static Task<HttpResponseMessage> PostAsync(
        HttpClient browser,
        string path,
        object body
    ) => browser.PostAsJsonAsync(path, body, CancellationToken);

    private static async Task<string> CurrentEmailAsync(HttpClient browser)
    {
        using var response = await browser.GetAsync(
            EmailChangeEndpoints.CurrentEmailPath,
            CancellationToken
        );
        response.EnsureSuccessStatusCode();

        return await PropertyAsync(response, "email")
            ?? throw new InvalidOperationException("The current email was null.");
    }

    // From the buffered body, so that a test can read more than one property.
    private static async Task<string?> PropertyAsync(HttpResponseMessage response, string name)
    {
        using var body = JsonDocument.Parse(
            await response.Content.ReadAsStringAsync(CancellationToken)
        );

        return body.RootElement.GetProperty(name).GetString();
    }
}
