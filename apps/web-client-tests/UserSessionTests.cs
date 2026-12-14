using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;

namespace B2cStarter.WebClient.Tests;

/// <summary>
/// Signing in to the web client through the identity host, here a stand-in that the BFF
/// reaches through its backchannel, staying signed in, and signing out. Each test plays the
/// browser, which follows the BFF's redirects to the identity host and back.
/// </summary>
public sealed class UserSessionTests : IAsyncLifetime
{
    private const string Email = "someone@example.test";
    private const string BaseAddress = "https://localhost";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    private readonly SpaBuildFactory _spaBuild = new();
    private readonly StandInIdentityProvider _identityProvider = new();

    // Starts at the real time, which the BFF's token validation reads, until a test
    // advances it.
#pragma warning disable RS0030 // Only to start the fake clock where the real one is.
    private readonly FakeTimeProvider _clock = new(TimeProvider.System.GetUtcNow());
#pragma warning restore RS0030

    private WebApplicationFactory<Program>? _factory;

    private WebApplicationFactory<Program> Factory =>
        _factory ?? throw new InvalidOperationException("The factory hasn't been created.");

    public ValueTask InitializeAsync()
    {
        _factory = _spaBuild.WithWebHostBuilder(host =>
            host.ConfigureTestServices(services =>
            {
                services.Configure<OpenIdConnectOptions>(
                    OpenIdConnectDefaults.AuthenticationScheme,
                    options => options.BackchannelHttpHandler = _identityProvider
                );
                services.AddSingleton<TimeProvider>(_clock);
            })
        );
        return ValueTask.CompletedTask;
    }

    [Fact]
    public async Task User_WhenSignedOut_IsAnUnauthorizedProblem()
    {
        using var browser = CreateBrowser();

        using var response = await browser.GetAsync("/bff/user", CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task SignIn_SendsTheBrowserToTheIdentityHost_ForACodeWithPkce()
    {
        using var browser = CreateBrowser();

        using var response = await browser.GetAsync(
            "/bff/sign-in?returnUrl=/items",
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        var location = response.Headers.Location!;
        Assert.Equal(
            StandInIdentityProvider.Authority + StandInIdentityProvider.AuthorizationPath,
            location.GetLeftPart(UriPartial.Path)
        );
        var parameters = QueryHelpers.ParseQuery(location.Query);
        Assert.Equal("code", parameters["response_type"]);
        Assert.Equal("S256", parameters["code_challenge_method"]);
        Assert.Equal(
            ["openid", "email", "offline_access"],
            parameters["scope"].ToString().Split(' ')
        );
        Assert.Equal($"{BaseAddress}/signin-oidc", parameters["redirect_uri"]);
    }

    [Fact]
    public async Task SignIn_ReturnsTheBrowserToTheRouteItAskedFor_SignedIn()
    {
        using var browser = CreateBrowser();

        var landing = await SignInAsync(browser, "/items?tier=gold");

        Assert.Equal("/items?tier=gold", landing);
        var user = await UserAsync(browser);
        Assert.Equal(Email, user.GetProperty("email").GetString());
    }

    // The stand-in redeems a code only for the client's secret and the PKCE verifier.
    [Fact]
    public async Task SignIn_RedeemsTheCode_AsAConfidentialClient_WithItsVerifier()
    {
        using var browser = CreateBrowser();

        await SignInAsync(browser);

        Assert.Single(_identityProvider.RedeemedCodes);
    }

    [Theory]
    [InlineData("https://elsewhere.example.test/")]
    [InlineData("//elsewhere.example.test/")]
    [InlineData("/\\elsewhere.example.test/")]
    // Local to ASP.NET Core, but a browser doesn't know the app's root by `~`.
    [InlineData("~/items")]
    public async Task SignIn_AskingToReturnToAnythingButALocalPath_ReturnsHome(string returnUrl)
    {
        using var browser = CreateBrowser();

        var landing = await SignInAsync(browser, returnUrl);

        Assert.Equal("/", landing);
    }

    [Fact]
    public async Task SignIn_WhenSignedIn_GoesStraightBack()
    {
        using var browser = CreateBrowser();
        await SignInAsync(browser);

        using var response = await browser.GetAsync(
            "/bff/sign-in?returnUrl=/items",
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal("/items", response.Headers.Location!.OriginalString);
    }

    // Everything the browser gets, whether a script could read it or not: each response's
    // headers, cookies included, and body, from the callback on.
    [Fact]
    public async Task Session_KeepsEveryTokenFromThePage()
    {
        using var browser = CreateBrowser();
        var start = await StandInIdentityProvider.StartSignInAsync(browser);
        var code = _identityProvider.Authorize(start, Email);
        var seen = new List<string>();

        using (
            var callback = await browser.GetAsync(
                StandInIdentityProvider.CallbackUri(start, code),
                CancellationToken
            )
        )
        {
            seen.Add(await EverythingInAsync(callback));
        }

        foreach (var path in new[] { "/", "/bff/user", "/bff/antiforgery-token" })
        {
            using var response = await browser.GetAsync(path, CancellationToken);
            Assert.True(response.IsSuccessStatusCode, $"{path} answered {response.StatusCode}.");
            seen.Add(await EverythingInAsync(response));
        }

        foreach (
            var token in new[]
            {
                _identityProvider.AccessToken!,
                _identityProvider.RefreshToken!,
                _identityProvider.IdToken!,
            }
        )
        {
            Assert.DoesNotContain(
                seen,
                response => response.Contains(token, StringComparison.Ordinal)
            );
        }
    }

    [Fact]
    public async Task Session_IsAnHttpOnlySecureSameSiteCookie_ThatOutlastsTheBrowser()
    {
        using var browser = CreateBrowser();
        var start = await StandInIdentityProvider.StartSignInAsync(browser);
        var code = _identityProvider.Authorize(start, Email);

        using var callback = await browser.GetAsync(
            StandInIdentityProvider.CallbackUri(start, code),
            CancellationToken
        );

        var session = Assert
            .Single(
                callback.Headers.GetValues("Set-Cookie"),
                cookie => cookie.StartsWith("web_client_session", StringComparison.Ordinal)
            )
            .ToLowerInvariant();
        Assert.Contains("httponly", session);
        Assert.Contains("secure", session);
        Assert.Contains("samesite=lax", session);
        Assert.Contains("expires=", session);
    }

    [Fact]
    public async Task Session_UnusedFor14Days_HasEnded()
    {
        using var browser = CreateBrowser();
        await SignInAsync(browser);

        _clock.Advance(TimeSpan.FromDays(14) + TimeSpan.FromMinutes(1));

        using var response = await browser.GetAsync("/bff/user", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Session_UsedWithin14Days_IsExtended()
    {
        using var browser = CreateBrowser();
        await SignInAsync(browser);

        _clock.Advance(TimeSpan.FromDays(13));
        await UserAsync(browser);
        _clock.Advance(TimeSpan.FromDays(13));

        await UserAsync(browser);
    }

    // Each renewal reissues a cookie that holds the tokens, so it waits a while.
    [Fact]
    public async Task Session_UsedAgainSoon_KeepsItsCookie()
    {
        using var browser = CreateBrowser();
        await SignInAsync(browser);

        _clock.Advance(TimeSpan.FromMinutes(59));
        using var response = await browser.GetAsync("/bff/user", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False(response.Headers.Contains("Set-Cookie"));
    }

    [Fact]
    public async Task SignOut_EndsTheSession_ThenTheIdentityHosts_ThenLandsSignedOut()
    {
        using var browser = CreateBrowser();
        await SignInAsync(browser);
        var signOutUrl = (await UserAsync(browser)).GetProperty("signOutUrl").GetString()!;

        using var signOut = await browser.GetAsync(signOutUrl, CancellationToken);

        Assert.Equal(HttpStatusCode.Redirect, signOut.StatusCode);
        var endSession = signOut.Headers.Location!;
        Assert.Equal(
            StandInIdentityProvider.Authority + StandInIdentityProvider.EndSessionPath,
            endSession.GetLeftPart(UriPartial.Path)
        );
        var parameters = QueryHelpers.ParseQuery(endSession.Query);
        Assert.Equal(_identityProvider.IdToken, parameters["id_token_hint"]);
        Assert.Equal(
            $"{BaseAddress}/signout-callback-oidc",
            parameters["post_logout_redirect_uri"]
        );
        using var signedOut = await browser.GetAsync("/bff/user", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, signedOut.StatusCode);

        // What the identity host sends the browser back to, once it has signed out too.
        using var back = await browser.GetAsync(
            QueryHelpers.AddQueryString("/signout-callback-oidc", "state", parameters["state"]!),
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.Redirect, back.StatusCode);
        Assert.Equal("/signed-out", back.Headers.Location!.OriginalString);
    }

    // Otherwise another site could sign the browser out by linking to it.
    [Theory]
    [InlineData("/bff/sign-out")]
    [InlineData("/bff/sign-out?sessionId=not-the-session")]
    public async Task SignOut_NotNamingTheSession_IsRefused_AndKeepsTheSession(string path)
    {
        using var browser = CreateBrowser();
        await SignInAsync(browser);

        using var response = await browser.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        await UserAsync(browser);
    }

    [Fact]
    public async Task SignOut_WhenSignedOut_LandsSignedOut()
    {
        using var browser = CreateBrowser();

        using var response = await browser.GetAsync("/bff/sign-out", CancellationToken);

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.Equal("/signed-out", response.Headers.Location!.OriginalString);
    }

    // As when a sign-in link is opened in another browser, which the identity host then
    // sends here without the cookies that the sign-in started with.
    [Fact]
    public async Task Callback_InAnotherBrowser_StartsSigningInAgain_ToTheSameRoute()
    {
        using var firstBrowser = CreateBrowser();
        var start = await StandInIdentityProvider.StartSignInAsync(firstBrowser, "/items");
        var code = _identityProvider.Authorize(start, Email);
        using var otherBrowser = CreateBrowser();

        using var callback = await otherBrowser.GetAsync(
            StandInIdentityProvider.CallbackUri(start, code),
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.Redirect, callback.StatusCode);
        var again = callback.Headers.Location!;
        var landing = await FinishSignInAsync(otherBrowser, again);
        Assert.Equal("/items", landing);
        await UserAsync(otherBrowser);
    }

    [Fact]
    public async Task Callback_FailingAfterStartingAgain_LandsOnTheFailurePage()
    {
        using var firstBrowser = CreateBrowser();
        var start = await StandInIdentityProvider.StartSignInAsync(firstBrowser);
        using var secondBrowser = CreateBrowser();
        using var firstFailure = await secondBrowser.GetAsync(
            StandInIdentityProvider.CallbackUri(start, _identityProvider.Authorize(start, Email)),
            CancellationToken
        );
        var again = firstFailure.Headers.Location!;
        using var thirdBrowser = CreateBrowser();

        using var secondFailure = await thirdBrowser.GetAsync(
            StandInIdentityProvider.CallbackUri(again, _identityProvider.Authorize(again, Email)),
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.Redirect, secondFailure.StatusCode);
        Assert.Equal(
            "/signed-out?signInFailed=true",
            secondFailure.Headers.Location!.OriginalString
        );
    }

    [Fact]
    public async Task ChangeEmail_WhenSignedIn_AsksTheIdentityHostForTheChange()
    {
        using var browser = CreateBrowser();
        await SignInAsync(browser);

        var request = await StandInIdentityProvider.StartChangeEmailAsync(browser);

        Assert.Equal(
            StandInIdentityProvider.Authority + StandInIdentityProvider.AuthorizationPath,
            request.GetLeftPart(UriPartial.Path)
        );
        var parameters = QueryHelpers.ParseQuery(request.Query);
        Assert.Equal("change_email", parameters["account_action"]);
        Assert.Equal("S256", parameters["code_challenge_method"]);
    }

    // So that the SPA shows the new email at once, and says it changed.
    [Fact]
    public async Task ChangeEmail_ThatChangesTheEmail_StartsANewSessionWithIt_AndSaysSo()
    {
        using var browser = CreateBrowser();
        await SignInAsync(browser);
        var before = await UserAsync(browser);
        var request = await StandInIdentityProvider.StartChangeEmailAsync(browser);

        var landing = await _identityProvider.FinishSignInAsync(
            browser,
            request,
            "changed@example.test"
        );

        Assert.Equal("/account?emailChanged=true", landing);
        var after = await UserAsync(browser);
        Assert.Equal("changed@example.test", after.GetProperty("email").GetString());
        Assert.NotEqual(
            before.GetProperty("signOutUrl").GetString(),
            after.GetProperty("signOutUrl").GetString()
        );
    }

    // A change that was cancelled at the identity host completes all the same, with the
    // same email.
    [Fact]
    public async Task ChangeEmail_ThatsCancelled_ReturnsWithoutSayingItChanged()
    {
        using var browser = CreateBrowser();
        await SignInAsync(browser);
        var request = await StandInIdentityProvider.StartChangeEmailAsync(browser, "/account");

        var landing = await FinishSignInAsync(browser, request);

        Assert.Equal("/account", landing);
        Assert.Equal(Email, (await UserAsync(browser)).GetProperty("email").GetString());
    }

    [Theory]
    [InlineData("https://elsewhere.example.test/")]
    [InlineData("//elsewhere.example.test/")]
    [InlineData("/\\elsewhere.example.test/")]
    // Local to ASP.NET Core, but a browser doesn't know the app's root by `~`.
    [InlineData("~/items")]
    public async Task ChangeEmail_AskingToReturnToAnythingButALocalPath_ReturnsToAccountSettings(
        string returnUrl
    )
    {
        using var browser = CreateBrowser();
        await SignInAsync(browser);
        var request = await StandInIdentityProvider.StartChangeEmailAsync(browser, returnUrl);

        var landing = await FinishSignInAsync(browser, request);

        Assert.Equal("/account", landing);
    }

    // There's no email to change, so it's a sign-in.
    [Fact]
    public async Task ChangeEmail_WhenSignedOut_SignsIn()
    {
        using var browser = CreateBrowser();

        var request = await StandInIdentityProvider.StartChangeEmailAsync(browser);

        Assert.False(QueryHelpers.ParseQuery(request.Query).ContainsKey("account_action"));
        Assert.Equal("/account", await FinishSignInAsync(browser, request));
    }

    [Fact]
    public async Task ChangeEmail_StartedAgainAfterItsCallbackFailed_StillAsksForTheChange()
    {
        using var browser = CreateBrowser();
        await SignInAsync(browser);
        var request = await StandInIdentityProvider.StartChangeEmailAsync(browser);
        using var otherBrowser = CreateBrowser();

        using var failure = await otherBrowser.GetAsync(
            StandInIdentityProvider.CallbackUri(
                request,
                _identityProvider.Authorize(request, Email)
            ),
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.Redirect, failure.StatusCode);
        Assert.Equal(
            "change_email",
            QueryHelpers.ParseQuery(failure.Headers.Location!.Query)["account_action"]
        );
    }

    public async ValueTask DisposeAsync()
    {
        // Which also disposes the factory made from it.
        await _spaBuild.DisposeAsync();
        _identityProvider.Dispose();
    }

    // Over HTTPS, since outside Development the BFF's cookies are `Secure`. It keeps
    // cookies, as a browser does, and doesn't follow redirects, so that a test can follow
    // them to the identity host itself.
    private HttpClient CreateBrowser() =>
        Factory.CreateClient(
            new WebApplicationFactoryClientOptions
            {
                BaseAddress = new Uri(BaseAddress),
                AllowAutoRedirect = false,
            }
        );

    private Task<string> SignInAsync(HttpClient browser, string returnUrl = "/") =>
        _identityProvider.SignInAsync(browser, Email, returnUrl);

    private Task<string> FinishSignInAsync(HttpClient browser, Uri authorizationRequest) =>
        _identityProvider.FinishSignInAsync(browser, authorizationRequest, Email);

    private static async Task<JsonElement> UserAsync(HttpClient browser)
    {
        using var response = await browser.GetAsync("/bff/user", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        return await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
    }

    private static async Task<string> EverythingInAsync(HttpResponseMessage response) =>
        string.Join(
            "\n",
            response
                .Headers.Concat(response.Content.Headers)
                .SelectMany(header => header.Value.Select(value => $"{header.Key}: {value}"))
                .Append(await response.Content.ReadAsStringAsync(CancellationToken))
        );
}
