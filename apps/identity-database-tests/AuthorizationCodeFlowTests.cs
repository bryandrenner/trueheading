using System.Buffers.Text;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using B2cStarter.Identity.ChangeEmail;
using Microsoft.AspNetCore.WebUtilities;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// A client signing someone in with the authorization code flow and PKCE, refreshing
/// their tokens, and signing them out, as the web client's BFF does.
/// </summary>
public sealed class AuthorizationCodeFlowTests(IdentityDatabaseFixture identity)
    : IClassFixture<IdentityDatabaseFixture>
{
    private const string Scopes = "openid email offline_access";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task SignedInIdentity_GetsACode_ThatRedeemsForTokensAboutIt()
    {
        using var client = identity.CreateClient();
        var identityId = await identity.SignInAsync(client, "code@example.test");
        var pkce = Pkce.New();

        var code = await AuthorizeAsync(client, pkce);
        using var response = await RedeemAsync(client, code, pkce.Verifier);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var tokens = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.False(string.IsNullOrEmpty(tokens.GetProperty("access_token").GetString()));
        Assert.False(string.IsNullOrEmpty(tokens.GetProperty("refresh_token").GetString()));
        var claims = Payload(tokens.GetProperty("id_token").GetString()!);
        Assert.Equal(identityId.ToString(), claims.GetProperty("sub").GetString());
        Assert.Equal("code@example.test", claims.GetProperty("email").GetString());
        Assert.True(claims.GetProperty("email_verified").GetBoolean());
    }

    // What the API validates, with the public keys alone: a signed JWT, rather than an
    // encrypted one, for the API, that soon expires.
    [Fact]
    public async Task AccessToken_IsASignedJwtForTheApi_ThatLastsFiveMinutes()
    {
        using var client = identity.CreateClient();
        var identityId = await identity.SignInAsync(client, "access@example.test");
        var pkce = Pkce.New();
        var code = await AuthorizeAsync(client, pkce);

        using var response = await RedeemAsync(client, code, pkce.Verifier);

        var tokens = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        var accessToken = tokens.GetProperty("access_token").GetString()!;
        Assert.Equal(3, accessToken.Split('.').Length);
        Assert.Equal("at+jwt", Header(accessToken).GetProperty("typ").GetString());
        var claims = Payload(accessToken);
        Assert.Equal(client.BaseAddress!.ToString(), claims.GetProperty("iss").GetString());
        Assert.Equal("api", claims.GetProperty("aud").GetString());
        Assert.Equal(identityId.ToString(), claims.GetProperty("sub").GetString());
        Assert.Equal("access@example.test", claims.GetProperty("email").GetString());
        Assert.Equal(
            300,
            claims.GetProperty("exp").GetInt64() - claims.GetProperty("iat").GetInt64()
        );
    }

    [Fact]
    public async Task RefreshToken_RedeemsForNewTokens()
    {
        using var client = identity.CreateClient();
        await identity.SignInAsync(client, "refresh@example.test");
        var refreshToken = await RefreshTokenAsync(client);

        using var response = await RefreshAsync(client, refreshToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var tokens = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.False(string.IsNullOrEmpty(tokens.GetProperty("access_token").GetString()));
        Assert.NotEqual(refreshToken, tokens.GetProperty("refresh_token").GetString());
    }

    // So that a client's other sessions learn of a change of email made in one, as the web
    // client's BFF does, without signing in again.
    [Fact]
    public async Task RefreshToken_AfterTheEmailChanges_GivesAnIdTokenWithTheNewEmail()
    {
        using var browser = identity.CreateClient();
        var identityId = await identity.SignInAsync(browser, "refresh-before@example.test");
        var refreshToken = await RefreshTokenAsync(browser);
        using var requested = await browser.PostAsJsonAsync(
            EmailChangeEndpoints.RequestPath,
            new { email = "refresh-after@example.test" },
            CancellationToken
        );
        using var changed = await browser.PostAsJsonAsync(
            EmailChangeEndpoints.CodePath,
            new { code = identity.Emails.LatestEmailChangeCodeTo("refresh-after@example.test") },
            CancellationToken
        );
        changed.EnsureSuccessStatusCode();

        using var response = await RefreshAsync(browser, refreshToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var claims = Payload(
            (await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
                .GetProperty("id_token")
                .GetString()!
        );
        Assert.Equal(identityId.ToString(), claims.GetProperty("sub").GetString());
        Assert.Equal("refresh-after@example.test", claims.GetProperty("email").GetString());
    }

    [Fact]
    public async Task RefreshToken_OfADeletedIdentity_IsRefused()
    {
        using var client = identity.CreateClient();
        var identityId = await identity.SignInAsync(client, "deleted@example.test");
        var refreshToken = await RefreshTokenAsync(client);
        await identity.DeleteIdentityAsync(identityId);

        using var response = await RefreshAsync(client, refreshToken);

        Assert.Equal("invalid_grant", await ErrorAsync(response));
    }

    // So that a code that leaked, such as through a log, is worth nothing.
    [Fact]
    public async Task Code_RedeemsOnlyOnce()
    {
        using var client = identity.CreateClient();
        await identity.SignInAsync(client, "once@example.test");
        var pkce = Pkce.New();
        var code = await AuthorizeAsync(client, pkce);
        using var first = await RedeemAsync(client, code, pkce.Verifier);

        using var second = await RedeemAsync(client, code, pkce.Verifier);

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal("invalid_grant", await ErrorAsync(second));
    }

    // So that whoever intercepts a code can't redeem it without the client's verifier.
    [Fact]
    public async Task Code_WithTheWrongVerifier_IsRefused()
    {
        using var client = identity.CreateClient();
        await identity.SignInAsync(client, "verifier@example.test");
        var code = await AuthorizeAsync(client, Pkce.New());

        using var response = await RedeemAsync(client, code, Pkce.New().Verifier);

        Assert.Equal("invalid_grant", await ErrorAsync(response));
    }

    [Fact]
    public async Task Code_WithTheWrongClientSecret_IsRefused()
    {
        using var client = identity.CreateClient();
        await identity.SignInAsync(client, "secret@example.test");
        var pkce = Pkce.New();
        var code = await AuthorizeAsync(client, pkce);

        using var response = await RedeemAsync(client, code, pkce.Verifier, "not-the-secret");

        Assert.Equal("invalid_client", await ErrorAsync(response));
    }

    // OpenIddict refuses it before it reaches the client's redirect URI, so no code is
    // issued that could be redeemed without a verifier.
    [Fact]
    public async Task Authorization_WithoutPkce_IsRefused()
    {
        using var client = identity.CreateClient();
        await identity.SignInAsync(client, "nopkce@example.test");
        using var request = AuthorizationRequest(pkce: null);

        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    // A redirect URI that isn't registered never receives anything, so the error is shown
    // rather than sent there.
    [Fact]
    public async Task Authorization_ForAnUnregisteredRedirectUri_IsRefused()
    {
        using var client = identity.CreateClient();
        await identity.SignInAsync(client, "redirect@example.test");
        using var request = AuthorizationRequest(
            Pkce.New(),
            redirectUri: "https://attacker.example.test/callback"
        );

        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Authorization_WhenSignedOut_SendsTheBrowserToSignIn_ThenBack()
    {
        using var client = identity.CreateClient();
        var pkce = Pkce.New();
        var authorization = AuthorizationUri(pkce, IdentityDatabaseFixture.RedirectUri);

        using var response = await client.GetAsync(authorization, CancellationToken);

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        var signIn = response.Headers.Location!;
        Assert.Equal("/sign-in", signIn.AbsolutePath);
        var returnUrl = QueryHelpers.ParseQuery(signIn.Query)["ReturnUrl"].ToString();
        Assert.StartsWith("/connect/authorize?", returnUrl, StringComparison.Ordinal);
        Assert.Contains($"code_challenge={pkce.Challenge}", returnUrl, StringComparison.Ordinal);
    }

    // The whole of what a visitor does, signing in with the email's code where the
    // client's authorization request sent them, then going back to it.
    [Fact]
    public async Task Authorization_WhenSignedOut_ContinuesOnceSignedIn()
    {
        using var browser = identity.CreateClient();
        var pkce = Pkce.New();
        using var signedOut = await browser.GetAsync(
            AuthorizationUri(pkce, IdentityDatabaseFixture.RedirectUri),
            CancellationToken
        );
        var returnUrl = QueryHelpers
            .ParseQuery(signedOut.Headers.Location!.Query)["ReturnUrl"]
            .ToString();

        using var requested = await browser.PostAsJsonAsync(
            "/api/sign-in/email",
            new { email = "returning@example.test", returnUrl },
            CancellationToken
        );
        using var signedIn = await browser.PostAsJsonAsync(
            "/api/sign-in/code",
            new { code = identity.Emails.LatestSignInEmailTo("returning@example.test").Code },
            CancellationToken
        );
        var next = (await signedIn.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("returnUrl")
            .GetString();
        using var authorized = await browser.GetAsync(next, CancellationToken);

        Assert.Equal(returnUrl, next);
        var parameters = RedirectParameters(authorized);
        Assert.Equal("the-state", parameters["state"]);
        using var tokens = await RedeemAsync(browser, parameters["code"].ToString(), pkce.Verifier);
        Assert.Equal(HttpStatusCode.OK, tokens.StatusCode);
    }

    // As an application-initiated action: the change-email page comes first, then the
    // request completes, as if it hadn't asked, so that the page needn't ask again.
    [Fact]
    public async Task Authorization_AskingToChangeTheEmail_GoesToItsPage_ThenBackWithoutAsking()
    {
        using var browser = identity.CreateClient();
        await identity.SignInAsync(browser, "action@example.test");
        var pkce = Pkce.New();

        using var response = await browser.GetAsync(
            ChangeEmailUri(AuthorizationUri(pkce, IdentityDatabaseFixture.RedirectUri)),
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.StartsWith(
            "/change-email?",
            response.Headers.Location!.OriginalString,
            StringComparison.Ordinal
        );
        var returnUrl = ChangeEmailReturnUrl(response);
        Assert.StartsWith("/connect/authorize?", returnUrl, StringComparison.Ordinal);
        Assert.Contains($"code_challenge={pkce.Challenge}", returnUrl, StringComparison.Ordinal);
        Assert.DoesNotContain("account_action", returnUrl, StringComparison.Ordinal);
        using var back = await browser.GetAsync(returnUrl, CancellationToken);
        Assert.Equal("the-state", RedirectParameters(back)["state"]);
    }

    // So that the user proves their current email before they change it.
    [Fact]
    public async Task Authorization_AskingToChangeTheEmail_WhenSignedOut_SignsInFirst()
    {
        using var browser = identity.CreateClient();

        using var response = await browser.GetAsync(
            ChangeEmailUri(AuthorizationUri(Pkce.New(), IdentityDatabaseFixture.RedirectUri)),
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        var signIn = response.Headers.Location!;
        Assert.Equal("/sign-in", signIn.AbsolutePath);
        var returnUrl = QueryHelpers.ParseQuery(signIn.Query)["ReturnUrl"].ToString();
        Assert.Contains("account_action=change_email", returnUrl, StringComparison.Ordinal);
    }

    // The whole of what a user does, changing their email where the client's request sent
    // them, then going back to it, for tokens that carry the new email.
    [Fact]
    public async Task Authorization_AfterTheEmailChanges_GivesTokensWithTheNewEmail()
    {
        using var browser = identity.CreateClient();
        var identityId = await identity.SignInAsync(browser, "before@example.test");
        var pkce = Pkce.New();
        using var page = await browser.GetAsync(
            ChangeEmailUri(AuthorizationUri(pkce, IdentityDatabaseFixture.RedirectUri)),
            CancellationToken
        );
        var returnUrl = ChangeEmailReturnUrl(page);

        using var requested = await browser.PostAsJsonAsync(
            "/api/email-change/email",
            new { email = "after@example.test", returnUrl },
            CancellationToken
        );
        using var changed = await browser.PostAsJsonAsync(
            "/api/email-change/code",
            new { code = identity.Emails.LatestEmailChangeCodeTo("after@example.test") },
            CancellationToken
        );
        var next = (await changed.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
            .GetProperty("returnUrl")
            .GetString();
        using var authorized = await browser.GetAsync(next, CancellationToken);
        using var tokens = await RedeemAsync(
            browser,
            RedirectParameters(authorized)["code"].ToString(),
            pkce.Verifier
        );

        Assert.Equal(returnUrl, next);
        var claims = Payload(
            (await tokens.Content.ReadFromJsonAsync<JsonElement>(CancellationToken))
                .GetProperty("id_token")
                .GetString()!
        );
        Assert.Equal(identityId.ToString(), claims.GetProperty("sub").GetString());
        Assert.Equal("after@example.test", claims.GetProperty("email").GetString());
    }

    [Fact]
    public async Task SignOut_WithTheIdentitysIdToken_SignsTheBrowserOut_AndGoesBackToTheClient()
    {
        using var browser = identity.CreateClient();
        await identity.SignInAsync(browser, "sign-out@example.test");
        var idToken = await IdTokenAsync(browser);

        using var response = await browser.GetAsync(
            EndSessionUri(idToken, IdentityDatabaseFixture.PostSignOutRedirectUri),
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        var location = response.Headers.Location!;
        Assert.StartsWith(
            IdentityDatabaseFixture.PostSignOutRedirectUri,
            location.ToString(),
            StringComparison.Ordinal
        );
        Assert.Equal("the-state", QueryHelpers.ParseQuery(location.Query)["state"]);
        Assert.False(await IsSignedInAsync(browser));
    }

    // Otherwise another site could sign a visitor out by linking to the endpoint.
    [Fact]
    public async Task SignOut_WithoutAnIdToken_KeepsTheBrowserSignedIn()
    {
        using var browser = identity.CreateClient();
        await identity.SignInAsync(browser, "no-hint@example.test");

        using var response = await browser.GetAsync(
            EndSessionUri(idToken: null, IdentityDatabaseFixture.PostSignOutRedirectUri),
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.True(await IsSignedInAsync(browser));
    }

    // An ID token is easy to come by: anyone who signs in gets their own.
    [Fact]
    public async Task SignOut_WithAnotherIdentitysIdToken_KeepsTheBrowserSignedIn()
    {
        using var someoneElse = identity.CreateClient();
        await identity.SignInAsync(someoneElse, "someone-else@example.test");
        var theirIdToken = await IdTokenAsync(someoneElse);
        using var browser = identity.CreateClient();
        await identity.SignInAsync(browser, "victim@example.test");

        using var response = await browser.GetAsync(
            EndSessionUri(theirIdToken, IdentityDatabaseFixture.PostSignOutRedirectUri),
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        Assert.True(await IsSignedInAsync(browser));
    }

    [Fact]
    public async Task SignOut_ToAnUnregisteredUri_IsRefused()
    {
        using var browser = identity.CreateClient();
        await identity.SignInAsync(browser, "sign-out-elsewhere@example.test");
        var idToken = await IdTokenAsync(browser);

        using var response = await browser.GetAsync(
            EndSessionUri(idToken, "https://attacker.example.test/signed-out"),
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.True(await IsSignedInAsync(browser));
    }

    private static string EndSessionUri(string? idToken, string postSignOutRedirectUri)
    {
        var parameters = new Dictionary<string, string?>
        {
            ["client_id"] = IdentityDatabaseFixture.ClientId,
            ["post_logout_redirect_uri"] = postSignOutRedirectUri,
            ["state"] = "the-state",
        };
        if (idToken is not null)
        {
            parameters["id_token_hint"] = idToken;
        }

        return QueryHelpers.AddQueryString("/connect/endsession", parameters);
    }

    // Whether an authorization request goes straight back to the client, rather than to
    // sign in.
    private static async Task<bool> IsSignedInAsync(HttpClient browser)
    {
        using var request = AuthorizationRequest(Pkce.New());
        using var response = await browser.SendAsync(request, CancellationToken);
        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);

        return response
            .Headers.Location!.ToString()
            .StartsWith(IdentityDatabaseFixture.RedirectUri, StringComparison.Ordinal);
    }

    // Has the signed-in browser's client sign in, and returns its ID token.
    private static async Task<string> IdTokenAsync(HttpClient client)
    {
        var pkce = Pkce.New();
        var code = await AuthorizeAsync(client, pkce);
        using var response = await RedeemAsync(client, code, pkce.Verifier);
        response.EnsureSuccessStatusCode();
        var tokens = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);

        return tokens.GetProperty("id_token").GetString()!;
    }

    // Has the signed-in browser's client sign in, and returns its refresh token.
    private static async Task<string> RefreshTokenAsync(HttpClient client)
    {
        var pkce = Pkce.New();
        var code = await AuthorizeAsync(client, pkce);
        using var response = await RedeemAsync(client, code, pkce.Verifier);
        response.EnsureSuccessStatusCode();
        var tokens = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);

        return tokens.GetProperty("refresh_token").GetString()!;
    }

    private static async Task<string> AuthorizeAsync(HttpClient client, Pkce pkce)
    {
        using var request = AuthorizationRequest(pkce);
        using var response = await client.SendAsync(request, CancellationToken);
        var parameters = RedirectParameters(response);
        Assert.Equal("the-state", parameters["state"]);

        return parameters["code"].ToString();
    }

    // The page's address is relative, unlike sign-in's, which the cookie handler makes
    // absolute.
    private static string ChangeEmailReturnUrl(HttpResponseMessage response) =>
        QueryHelpers
            .ParseQuery(
                new Uri(
                    new Uri(IdentityDatabaseFixture.PublicUrl),
                    response.Headers.Location!
                ).Query
            )["ReturnUrl"]
            .ToString();

    private static string ChangeEmailUri(string authorizationUri) =>
        QueryHelpers.AddQueryString(authorizationUri, "account_action", "change_email");

    private static HttpRequestMessage AuthorizationRequest(
        Pkce? pkce,
        string redirectUri = IdentityDatabaseFixture.RedirectUri
    ) => new(HttpMethod.Get, AuthorizationUri(pkce, redirectUri));

    private static string AuthorizationUri(Pkce? pkce, string redirectUri)
    {
        var parameters = new Dictionary<string, string?>
        {
            ["client_id"] = IdentityDatabaseFixture.ClientId,
            ["redirect_uri"] = redirectUri,
            ["response_type"] = "code",
            ["scope"] = Scopes,
            ["state"] = "the-state",
        };
        if (pkce is not null)
        {
            parameters["code_challenge"] = pkce.Challenge;
            parameters["code_challenge_method"] = "S256";
        }

        return QueryHelpers.AddQueryString("/connect/authorize", parameters);
    }

    // The parameters that the identity host sent back to the client's redirect URI.
    private static Dictionary<
        string,
        Microsoft.Extensions.Primitives.StringValues
    > RedirectParameters(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
        var location = response.Headers.Location!;
        Assert.StartsWith(
            IdentityDatabaseFixture.RedirectUri,
            location.ToString(),
            StringComparison.Ordinal
        );

        return QueryHelpers.ParseQuery(location.Query);
    }

    private static Task<HttpResponseMessage> RedeemAsync(
        HttpClient client,
        string code,
        string verifier,
        string clientSecret = IdentityDatabaseFixture.ClientSecret
    ) =>
        TokenRequestAsync(
            client,
            new()
            {
                ["grant_type"] = "authorization_code",
                ["code"] = code,
                ["code_verifier"] = verifier,
                ["redirect_uri"] = IdentityDatabaseFixture.RedirectUri,
                ["client_id"] = IdentityDatabaseFixture.ClientId,
                ["client_secret"] = clientSecret,
            }
        );

    private static Task<HttpResponseMessage> RefreshAsync(HttpClient client, string refreshToken) =>
        TokenRequestAsync(
            client,
            new()
            {
                ["grant_type"] = "refresh_token",
                ["refresh_token"] = refreshToken,
                ["client_id"] = IdentityDatabaseFixture.ClientId,
                ["client_secret"] = IdentityDatabaseFixture.ClientSecret,
            }
        );

    private static async Task<HttpResponseMessage> TokenRequestAsync(
        HttpClient client,
        Dictionary<string, string> form
    )
    {
        using var content = new FormUrlEncodedContent(form);
        return await client.PostAsync("/connect/token", content, CancellationToken);
    }

    private static async Task<string?> ErrorAsync(HttpResponseMessage response)
    {
        Assert.False(
            response.IsSuccessStatusCode,
            $"The request succeeded, with {response.StatusCode}."
        );
        var body = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);

        return body.GetProperty("error").GetString();
    }

    // A JWT's claims, which an ID token carries readably, since it's signed, not encrypted.
    private static JsonElement Header(string jwt) =>
        JsonDocument.Parse(Base64Url.DecodeFromChars(jwt.Split('.')[0])).RootElement;

    private static JsonElement Payload(string jwt) =>
        JsonDocument.Parse(Base64Url.DecodeFromChars(jwt.Split('.')[1])).RootElement;
}
