using System.Buffers.Text;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// A client signing someone in with the authorization code flow and PKCE, then
/// refreshing their tokens, as the web client's BFF will.
/// </summary>
public sealed class AuthorizationCodeFlowTests(IdentityDatabaseFixture identity)
    : IClassFixture<IdentityDatabaseFixture>
{
    private const string Scopes = "openid email offline_access";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task SignedInIdentity_GetsACode_ThatRedeemsForTokensAboutIt()
    {
        var identityId = await identity.CreateIdentityAsync("code@example.test");
        var pkce = Pkce.New();
        using var client = identity.CreateClient();

        var code = await AuthorizeAsync(client, identityId, pkce);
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

    [Fact]
    public async Task RefreshToken_RedeemsForNewTokens()
    {
        var identityId = await identity.CreateIdentityAsync("refresh@example.test");
        using var client = identity.CreateClient();
        var refreshToken = await SignInAsync(client, identityId);

        using var response = await RefreshAsync(client, refreshToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var tokens = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.False(string.IsNullOrEmpty(tokens.GetProperty("access_token").GetString()));
        Assert.NotEqual(refreshToken, tokens.GetProperty("refresh_token").GetString());
    }

    [Fact]
    public async Task RefreshToken_OfADeletedIdentity_IsRefused()
    {
        var identityId = await identity.CreateIdentityAsync("deleted@example.test");
        using var client = identity.CreateClient();
        var refreshToken = await SignInAsync(client, identityId);
        await identity.DeleteIdentityAsync(identityId);

        using var response = await RefreshAsync(client, refreshToken);

        Assert.Equal("invalid_grant", await ErrorAsync(response));
    }

    // So that a code that leaked, such as through a log, is worth nothing.
    [Fact]
    public async Task Code_RedeemsOnlyOnce()
    {
        var identityId = await identity.CreateIdentityAsync("once@example.test");
        var pkce = Pkce.New();
        using var client = identity.CreateClient();
        var code = await AuthorizeAsync(client, identityId, pkce);
        using var first = await RedeemAsync(client, code, pkce.Verifier);

        using var second = await RedeemAsync(client, code, pkce.Verifier);

        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal("invalid_grant", await ErrorAsync(second));
    }

    // So that whoever intercepts a code can't redeem it without the client's verifier.
    [Fact]
    public async Task Code_WithTheWrongVerifier_IsRefused()
    {
        var identityId = await identity.CreateIdentityAsync("verifier@example.test");
        using var client = identity.CreateClient();
        var code = await AuthorizeAsync(client, identityId, Pkce.New());

        using var response = await RedeemAsync(client, code, Pkce.New().Verifier);

        Assert.Equal("invalid_grant", await ErrorAsync(response));
    }

    [Fact]
    public async Task Code_WithTheWrongClientSecret_IsRefused()
    {
        var identityId = await identity.CreateIdentityAsync("secret@example.test");
        var pkce = Pkce.New();
        using var client = identity.CreateClient();
        var code = await AuthorizeAsync(client, identityId, pkce);

        using var response = await RedeemAsync(client, code, pkce.Verifier, "not-the-secret");

        Assert.Equal("invalid_client", await ErrorAsync(response));
    }

    // OpenIddict refuses it before it reaches the client's redirect URI, so no code is
    // issued that could be redeemed without a verifier.
    [Fact]
    public async Task Authorization_WithoutPkce_IsRefused()
    {
        var identityId = await identity.CreateIdentityAsync("nopkce@example.test");
        using var client = identity.CreateClient();
        using var request = AuthorizationRequest(identityId, pkce: null);

        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    // A redirect URI that isn't registered never receives anything, so the error is shown
    // rather than sent there.
    [Fact]
    public async Task Authorization_ForAnUnregisteredRedirectUri_IsRefused()
    {
        var identityId = await identity.CreateIdentityAsync("redirect@example.test");
        using var client = identity.CreateClient();
        using var request = AuthorizationRequest(
            identityId,
            Pkce.New(),
            redirectUri: "https://attacker.example.test/callback"
        );

        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Authorization_WhenSignedOut_SendsTheBrowserToSignIn_ThenBack()
    {
        await using var signedOut = identity.WithItsOwnSignIn();
        using var client = signedOut.CreateClient(new() { AllowAutoRedirect = false });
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

    // Signs in, and returns the refresh token.
    private static async Task<string> SignInAsync(HttpClient client, Guid identityId)
    {
        var pkce = Pkce.New();
        var code = await AuthorizeAsync(client, identityId, pkce);
        using var response = await RedeemAsync(client, code, pkce.Verifier);
        response.EnsureSuccessStatusCode();
        var tokens = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);

        return tokens.GetProperty("refresh_token").GetString()!;
    }

    private static async Task<string> AuthorizeAsync(HttpClient client, Guid identityId, Pkce pkce)
    {
        using var request = AuthorizationRequest(identityId, pkce);
        using var response = await client.SendAsync(request, CancellationToken);
        var parameters = RedirectParameters(response);
        Assert.Equal("the-state", parameters["state"]);

        return parameters["code"].ToString();
    }

    private static HttpRequestMessage AuthorizationRequest(
        Guid identityId,
        Pkce? pkce,
        string redirectUri = IdentityDatabaseFixture.RedirectUri
    )
    {
        var request = new HttpRequestMessage(HttpMethod.Get, AuthorizationUri(pkce, redirectUri));
        request.Headers.Add(TestSignIn.Header, identityId.ToString());
        return request;
    }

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
    private static JsonElement Payload(string jwt) =>
        JsonDocument.Parse(Base64Url.DecodeFromChars(jwt.Split('.')[1])).RootElement;
}
