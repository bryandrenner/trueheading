using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using B2cStarter.Identity.SignIn;
using B2cStarter.Identity.Tests;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// Continuing with an email, and proving it with the emailed link or code, as a visitor
/// does through the sign-in UI. Each test uses an email of its own.
/// </summary>
public sealed class EmailSignInTests(IdentityDatabaseFixture identity)
    : IClassFixture<IdentityDatabaseFixture>
{
    private const string IdentityCookie = ".AspNetCore.Identity.Application";

    private static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(15);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // So that the form can't tell anyone whether an email has an identity. That it takes
    // the same time follows from doing the same work: it never looks the identity up.
    [Fact]
    public async Task Request_ForAKnownAndANewEmail_GetsTheSameResponse()
    {
        await identity.CreateIdentityAsync("known@example.test");
        using var browser = identity.CreateClient();

        using var known = await RequestAsync(browser, "known@example.test");
        using var unknown = await RequestAsync(browser, "unknown@example.test");

        Assert.Equal(HttpStatusCode.NoContent, known.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, unknown.StatusCode);
        Assert.Equal(
            await known.Content.ReadAsStringAsync(CancellationToken),
            await unknown.Content.ReadAsStringAsync(CancellationToken)
        );
        Assert.Equal(HeaderNames(known), HeaderNames(unknown));
        Assert.Equal(
            WithoutValue(Assert.Single(known.Headers.GetValues("Set-Cookie"))),
            WithoutValue(Assert.Single(unknown.Headers.GetValues("Set-Cookie")))
        );
    }

    [Fact]
    public async Task Request_EmailsALinkToTheSignInUi_AndASixDigitCode()
    {
        using var browser = identity.CreateClient();

        using var response = await RequestAsync(browser, "emailed@example.test");

        response.EnsureSuccessStatusCode();
        var email = identity.Emails.LatestSignInEmailTo("emailed@example.test");
        Assert.StartsWith(
            $"{IdentityFactory.PublicUrl}/sign-in/link#",
            email.Link.ToString(),
            StringComparison.Ordinal
        );
        Assert.Matches("^[0-9]{6}$", email.Code);
        Assert.Equal(15, email.ExpiresInMinutes);
    }

    // Only once it's proven, so that no one gets an identity for an email they don't own.
    [Fact]
    public async Task Request_ForANewEmail_CreatesNoIdentity()
    {
        using var browser = identity.CreateClient();

        using var response = await RequestAsync(browser, "unproven@example.test");

        response.EnsureSuccessStatusCode();
        Assert.Null(await identity.IdentityIdAsync("unproven@example.test"));
    }

    // Binds the code to this browser, only on the sign-in endpoints, and only from this
    // site.
    [Fact]
    public async Task Request_SetsAStrictHttpOnlyCookie_ForTheSignInEndpoints()
    {
        using var browser = identity.CreateClient();

        using var response = await RequestAsync(browser, "cookie@example.test");

        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"));
        Assert.StartsWith("sign_in_browser=", cookie, StringComparison.Ordinal);
        Assert.Contains("path=/api/sign-in", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("max-age=900", cookie, StringComparison.OrdinalIgnoreCase);
    }

    // So that reading the table signs no one in. The code's hash is keyed by the
    // browser's binding, so that it can't be found by hashing each of a million codes.
    [Fact]
    public async Task Request_KeepsOnlyHashesOfItsSecrets()
    {
        using var browser = identity.CreateClient();
        using var response = await RequestAsync(browser, "hashed@example.test");
        var email = identity.Emails.LatestSignInEmailTo("hashed@example.test");

        await using var context = identity.NewContext();
        var stored = await context.PendingSignIns.SingleAsync(
            signIn => signIn.Email == "hashed@example.test",
            CancellationToken
        );

        Assert.Equal(
            SHA256.HashData(
                Encoding.UTF8.GetBytes(identity.Emails.LatestLinkTokenTo("hashed@example.test"))
            ),
            stored.LinkTokenHash
        );
        Assert.Equal(32, stored.CodeHash.Length);
        Assert.NotEqual(SHA256.HashData(Encoding.UTF8.GetBytes(email.Code)), stored.CodeHash);
    }

    [Fact]
    public async Task Link_SignsInTheBrowserThatOpensIt_AndCreatesTheIdentity()
    {
        using var asking = identity.CreateClient();
        await RequestAsync(asking, "linked@example.test");
        using var opening = identity.CreateClient();

        using var response = await RedeemLinkAsync(opening, LinkTokenTo("linked@example.test"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("/signed-in", await ReturnUrlAsync(response));
        Assert.Contains(response.Headers.GetValues("Set-Cookie"), IsIdentityCookie);
        Assert.NotNull(await identity.IdentityIdAsync("linked@example.test"));
    }

    // So that the link's page can ask its owner to confirm, and an email scanner that
    // opens the link first doesn't use it up.
    [Fact]
    public async Task LinkEmail_NamesTheEmail_WithoutUsingTheLink()
    {
        using var browser = identity.CreateClient();
        await RequestAsync(browser, "Inspected@example.test");
        var token = LinkTokenTo("Inspected@example.test");

        using var inspected = await PostAsync(
            browser,
            EmailSignInEndpoints.LinkEmailPath,
            new { token }
        );
        using var redeemed = await RedeemLinkAsync(browser, token);

        Assert.Equal(HttpStatusCode.OK, inspected.StatusCode);
        Assert.Equal(
            "Inspected@example.test",
            (await inspected.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
                .GetProperty("email")
                .GetString()
        );
        Assert.Equal(HttpStatusCode.OK, redeemed.StatusCode);
    }

    [Fact]
    public async Task Link_WorksOnce()
    {
        using var browser = identity.CreateClient();
        await RequestAsync(browser, "link-once@example.test");
        var token = LinkTokenTo("link-once@example.test");
        using var first = await RedeemLinkAsync(browser, token);

        using var second = await RedeemLinkAsync(identity.CreateClient(), token);
        using var inspected = await PostAsync(
            browser,
            EmailSignInEndpoints.LinkEmailPath,
            new { token }
        );

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        await AssertProblemAsync(second, "signInExpired");
        await AssertProblemAsync(inspected, "signInExpired");
    }

    [Fact]
    public async Task Link_After15Minutes_HasExpired()
    {
        using var browser = identity.CreateClient();
        await RequestAsync(browser, "link-late@example.test");
        identity.Clock.Advance(Lifetime);

        using var response = await RedeemLinkAsync(browser, LinkTokenTo("link-late@example.test"));

        await AssertProblemAsync(response, "signInExpired");
    }

    [Fact]
    public async Task UnknownLink_HasExpired()
    {
        using var browser = identity.CreateClient();

        using var response = await RedeemLinkAsync(browser, "not-a-token-anyone-was-sent");

        await AssertProblemAsync(response, "signInExpired");
    }

    [Fact]
    public async Task Code_SignsInTheBrowserThatAskedForIt()
    {
        using var browser = identity.CreateClient();
        await RequestAsync(browser, "coded@example.test");

        using var response = await RedeemCodeAsync(browser, CodeTo("coded@example.test"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains(response.Headers.GetValues("Set-Cookie"), IsIdentityCookie);
        Assert.NotNull(await identity.IdentityIdAsync("coded@example.test"));
    }

    // So that whoever reads the code, without the browser that asked, can't use it.
    [Fact]
    public async Task Code_InAnotherBrowser_DoesNotSignIn()
    {
        using var asking = identity.CreateClient();
        await RequestAsync(asking, "elsewhere@example.test");
        using var other = identity.CreateClient();

        using var response = await RedeemCodeAsync(other, CodeTo("elsewhere@example.test"));

        await AssertProblemAsync(response, "signInExpired");
        Assert.Null(await identity.IdentityIdAsync("elsewhere@example.test"));
    }

    [Fact]
    public async Task Code_WorksOnce()
    {
        using var browser = identity.CreateClient();
        await RequestAsync(browser, "code-once@example.test");
        var code = CodeTo("code-once@example.test");
        using var first = await RedeemCodeAsync(browser, code);

        using var second = await RedeemCodeAsync(browser, code);

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        await AssertProblemAsync(second, "signInExpired");
    }

    [Fact]
    public async Task Code_After15Minutes_HasExpired()
    {
        using var browser = identity.CreateClient();
        await RequestAsync(browser, "code-late@example.test");
        identity.Clock.Advance(Lifetime);

        using var response = await RedeemCodeAsync(browser, CodeTo("code-late@example.test"));

        await AssertProblemAsync(response, "signInExpired");
    }

    [Fact]
    public async Task WrongCode_SaysHowManyAttemptsAreLeft()
    {
        using var browser = identity.CreateClient();
        await RequestAsync(browser, "wrong@example.test");

        using var response = await RedeemCodeAsync(browser, WrongCode("wrong@example.test"));

        var problem = await AssertProblemAsync(response, "wrongCode");
        Assert.Equal(4, problem.GetProperty("attemptsLeft").GetInt32());
    }

    [Fact]
    public async Task WrongCode_FiveTimes_StopsTheCodeWorking()
    {
        using var browser = identity.CreateClient();
        await RequestAsync(browser, "guessed@example.test");
        var wrong = WrongCode("guessed@example.test");
        for (var attempt = 1; attempt < 5; attempt++)
        {
            using var guess = await RedeemCodeAsync(browser, wrong);
            await AssertProblemAsync(guess, "wrongCode");
        }

        using var fifth = await RedeemCodeAsync(browser, wrong);
        using var right = await RedeemCodeAsync(browser, CodeTo("guessed@example.test"));

        await AssertProblemAsync(fifth, "tooManyWrongCodes");
        await AssertProblemAsync(right, "tooManyWrongCodes");
        Assert.Null(await identity.IdentityIdAsync("guessed@example.test"));
    }

    [Fact]
    public async Task NewerEmail_StopsTheEarliersLinkAndCodeWorking()
    {
        using var browser = identity.CreateClient();
        await RequestAsync(browser, "superseded@example.test");
        var earlierToken = LinkTokenTo("superseded@example.test");
        var earlierCode = CodeTo("superseded@example.test");
        using var otherBrowser = identity.CreateClient();
        await RequestAsync(otherBrowser, "superseded@example.test");

        using var link = await RedeemLinkAsync(browser, earlierToken);
        using var code = await RedeemCodeAsync(browser, earlierCode);
        using var newer = await RedeemCodeAsync(otherBrowser, CodeTo("superseded@example.test"));

        await AssertProblemAsync(link, "signInExpired");
        await AssertProblemAsync(code, "signInExpired");
        Assert.Equal(HttpStatusCode.OK, newer.StatusCode);
    }

    // The same address, typed in another case, or with a decomposed accent, is the same
    // identity, so that no one gets two.
    [Fact]
    public async Task Proof_OfAKnownEmail_TypedAnotherWay_SignsInItsIdentity()
    {
        var known = await identity.CreateIdentityAsync("r\u00e9mi@example.test");
        using var browser = identity.CreateClient();
        await RequestAsync(browser, "  RE\u0301MI@Example.TEST ");

        // Trimmed and precomposed, but otherwise as typed.
        using var response = await RedeemCodeAsync(browser, CodeTo("R\u00c9MI@Example.TEST"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(known, await identity.IdentityIdAsync("r\u00e9mi@example.test"));
        await using var context = identity.NewContext();
        Assert.Equal(
            1,
            await context.Users.CountAsync(
                user => user.NormalizedEmail == "R\u00c9MI@EXAMPLE.TEST",
                CancellationToken
            )
        );
    }

    [Fact]
    public async Task Proof_GivesBackTheLocalUrlToReturnTo()
    {
        using var browser = identity.CreateClient();
        await RequestAsync(browser, "return@example.test", "/connect/authorize?client_id=x");

        using var response = await RedeemCodeAsync(browser, CodeTo("return@example.test"));

        Assert.Equal("/connect/authorize?client_id=x", await ReturnUrlAsync(response));
    }

    [Fact]
    public async Task Proof_OfARequestToReturnElsewhere_GoesToTheSignedInPage()
    {
        using var browser = identity.CreateClient();
        await RequestAsync(
            browser,
            "elsewhere-return@example.test",
            "https://attacker.example.test/"
        );

        using var response = await RedeemCodeAsync(
            browser,
            CodeTo("elsewhere-return@example.test")
        );

        Assert.Equal("/signed-in", await ReturnUrlAsync(response));
    }

    // The email that wasn't sent changes nothing, so the last one that was still works.
    [Fact]
    public async Task Request_WhenTheEmailIsntSent_IsAProblem_AndTheLastEmailStillWorks()
    {
        using var browser = identity.CreateClient();
        await RequestAsync(browser, "unsent@example.test");
        var token = LinkTokenTo("unsent@example.test");
        identity.Emails.RefuseNext();

        using var refused = await RequestAsync(identity.CreateClient(), "unsent@example.test");
        using var redeemed = await RedeemLinkAsync(browser, token);

        await AssertProblemAsync(refused, "emailNotSent", HttpStatusCode.ServiceUnavailable);
        Assert.Equal(HttpStatusCode.OK, redeemed.StatusCode);
    }

    private string LinkTokenTo(string email) => identity.Emails.LatestLinkTokenTo(email);

    private string CodeTo(string email) => identity.Emails.LatestSignInEmailTo(email).Code;

    // A code that the email's isn't, whatever that is.
    private string WrongCode(string email) => CodeTo(email) == "000000" ? "000001" : "000000";

    private static Task<HttpResponseMessage> RequestAsync(
        HttpClient browser,
        string email,
        string? returnUrl = null
    ) => PostAsync(browser, EmailSignInEndpoints.RequestPath, new { email, returnUrl });

    private static Task<HttpResponseMessage> RedeemLinkAsync(HttpClient browser, string token) =>
        PostAsync(browser, EmailSignInEndpoints.LinkPath, new { token });

    private static Task<HttpResponseMessage> RedeemCodeAsync(HttpClient browser, string code) =>
        PostAsync(browser, EmailSignInEndpoints.CodePath, new { code });

    private static Task<HttpResponseMessage> PostAsync(
        HttpClient browser,
        string path,
        object body
    ) => browser.PostAsJsonAsync(path, body, CancellationToken);

    private static async Task<string?> ReturnUrlAsync(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();

        return (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("returnUrl")
            .GetString();
    }

    private static async Task<JsonElement> AssertProblemAsync(
        HttpResponseMessage response,
        string code,
        HttpStatusCode status = HttpStatusCode.BadRequest
    )
    {
        Assert.Equal(status, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal(code, problem.GetProperty("code").GetString());

        return problem;
    }

    private static bool IsIdentityCookie(string setCookie) =>
        setCookie.StartsWith(IdentityCookie + "=", StringComparison.Ordinal);

    private static string[] HeaderNames(HttpResponseMessage response) =>
        [.. response.Headers.Select(header => header.Key).Order(StringComparer.Ordinal)];

    // A cookie's attributes, without the random value that differs each time.
    private static string WithoutValue(string setCookie) =>
        setCookie[setCookie.IndexOf(';', StringComparison.Ordinal)..];
}
