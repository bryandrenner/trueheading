using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Primitives;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace B2cStarter.WebClient.Tests;

/// <summary>
/// Stands in for the identity host, as the BFF's backchannel reaches it: its discovery
/// document, its signing keys, and its token endpoint, which redeems codes and refresh
/// tokens. A test plays the browser's part at its authorization endpoint with
/// <see cref="Authorize"/>, or signs a browser in with <see cref="SignInAsync"/>.
/// </summary>
/// <remarks>
/// It checks what the identity host would, of what the BFF sends it: the client's secret,
/// the code, its redirect URI, and the PKCE verifier against the challenge, and the latest
/// refresh token. Each redemption issues new access, refresh, and ID tokens, the access
/// token valid for <see cref="AccessTokenLifetime"/>. Each email has a subject of its own,
/// which stays its identity's when <see cref="ChangeEmail"/> changes it.
/// </remarks>
public sealed class StandInIdentityProvider : HttpMessageHandler
{
    public const string Authority = "https://auth.example.test";
    public const string ClientId = "web-client";
    public const string ClientSecret = "a-test-client-secret";
    public const string AuthorizationPath = "/connect/authorize";
    public const string EndSessionPath = "/connect/endsession";

    // As the identity host's discovery names it, with a trailing slash.
    private const string Issuer = Authority + "/";

    /// <summary>How long each access token lasts, as the identity host's do.</summary>
    public static readonly TimeSpan AccessTokenLifetime = TimeSpan.FromMinutes(5);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    private readonly RSA _rsa = RSA.Create(2048);
    private readonly RSA _otherRsa = RSA.Create(2048);
    private readonly Dictionary<string, Grant> _grants = [];
    private readonly Dictionary<string, string> _subjects = [];

    // Whose tokens the last redemption issued, which a refresh issues again.
    private Session? _session;

    /// <summary>The access token that the last redemption issued.</summary>
    public string? AccessToken { get; private set; }

    /// <summary>
    /// The refresh token that the last redemption issued, the only one it accepts.
    /// </summary>
    public string? RefreshToken { get; private set; }

    /// <summary>The ID token that the last redemption issued.</summary>
    public string? IdToken { get; private set; }

    /// <summary>Each code that the BFF redeemed.</summary>
    public List<string> RedeemedCodes { get; } = [];

    /// <summary>How many times the BFF redeemed a refresh token.</summary>
    public int Refreshes { get; private set; }

    /// <summary>
    /// Whether it refuses every refresh token, as the identity host does once the
    /// identity is deleted.
    /// </summary>
    public bool RefusesRefreshTokens { get; set; }

    /// <summary>Whether its token endpoint can't be reached, as in an outage.</summary>
    public bool IsUnreachable { get; set; }

    /// <summary>
    /// Whether a refresh's ID token is signed with a key that its discovery doesn't
    /// publish, as a forged one would be.
    /// </summary>
    public bool SignsRefreshedIdTokensWithAnotherKey { get; set; }

    /// <summary>Whether a refresh's ID token names another subject than the session's.</summary>
    public bool IssuesRefreshedIdTokensForAnotherSubject { get; set; }

    /// <summary>
    /// Changes the signed-in identity's email, as the identity host does once its owner
    /// proves a new one, perhaps in another browser, so that the next refresh's ID token
    /// carries it.
    /// </summary>
    public void ChangeEmail(string email)
    {
        var session = _session ?? throw new InvalidOperationException("No one has signed in yet.");
        _subjects[email] = session.Subject;
        _session = session with { Email = email };
    }

    /// <summary>
    /// Answers an authorization request as the identity host does for a browser that's
    /// signed in, and returns the code it would send back.
    /// </summary>
    public string Authorize(Uri request, string email)
    {
        Assert.Equal(Authority + AuthorizationPath, request.GetLeftPart(UriPartial.Path));
        var parameters = QueryHelpers.ParseQuery(request.Query);
        Assert.Equal(ClientId, parameters["client_id"]);
        Assert.Equal("code", parameters["response_type"]);
        Assert.Equal("S256", parameters["code_challenge_method"]);

        var code = Guid.NewGuid().ToString("N");
        _grants[code] = new Grant(
            parameters["nonce"].ToString(),
            parameters["code_challenge"].ToString(),
            parameters["redirect_uri"].ToString(),
            email
        );
        return code;
    }

    /// <summary>
    /// Signs the browser in to the BFF, as someone whose identity host session is already
    /// signed in does, and returns where the BFF sent it once back.
    /// </summary>
    public async Task<string> SignInAsync(HttpClient browser, string email, string returnUrl = "/")
    {
        var start = await StartSignInAsync(browser, returnUrl);
        return await FinishSignInAsync(browser, start, email);
    }

    /// <summary>
    /// Asks the BFF to sign the browser in, and returns the authorization request that it
    /// sent the browser to.
    /// </summary>
    public static async Task<Uri> StartSignInAsync(HttpClient browser, string returnUrl = "/")
    {
        using var response = await browser.GetAsync(
            QueryHelpers.AddQueryString("/bff/sign-in", "returnUrl", returnUrl),
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);

        return response.Headers.Location!;
    }

    /// <summary>
    /// Sends the browser to the BFF to change the email, and returns the authorization
    /// request that the BFF sent it to the identity host with.
    /// </summary>
    public static async Task<Uri> StartChangeEmailAsync(
        HttpClient browser,
        string returnUrl = "/account"
    )
    {
        using var response = await browser.GetAsync(
            QueryHelpers.AddQueryString("/bff/change-email", "returnUrl", returnUrl),
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);

        return response.Headers.Location!;
    }

    /// <summary>
    /// Answers the authorization request, sends the browser back to the BFF with the code,
    /// and returns where the BFF sent it then.
    /// </summary>
    public async Task<string> FinishSignInAsync(
        HttpClient browser,
        Uri authorizationRequest,
        string email
    )
    {
        var code = Authorize(authorizationRequest, email);
        using var callback = await browser.GetAsync(
            CallbackUri(authorizationRequest, code),
            CancellationToken
        );
        Assert.Equal(HttpStatusCode.Redirect, callback.StatusCode);

        return callback.Headers.Location!.OriginalString;
    }

    /// <summary>Where the identity host sends the browser back to, with the code.</summary>
    public static string CallbackUri(Uri authorizationRequest, string code)
    {
        var parameters = QueryHelpers.ParseQuery(authorizationRequest.Query);
        return QueryHelpers.AddQueryString(
            parameters["redirect_uri"]!,
            new Dictionary<string, string?> { ["code"] = code, ["state"] = parameters["state"] }
        );
    }

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request,
        CancellationToken cancellationToken
    ) =>
        request.RequestUri!.AbsolutePath switch
        {
            "/.well-known/openid-configuration" => Json(Discovery()),
            "/.well-known/jwks" => Json(Keys()),
            "/connect/token" when IsUnreachable => throw new HttpRequestException(
                "The stand-in identity host can't be reached."
            ),
            "/connect/token" => await RedeemAsync(request, cancellationToken),
            _ => new HttpResponseMessage(HttpStatusCode.NotFound),
        };

    protected override void Dispose(bool disposing)
    {
        _rsa.Dispose();
        _otherRsa.Dispose();
        base.Dispose(disposing);
    }

    private static Dictionary<string, object> Discovery() =>
        new Dictionary<string, object>
        {
            ["issuer"] = Issuer,
            ["authorization_endpoint"] = Authority + AuthorizationPath,
            ["token_endpoint"] = Authority + "/connect/token",
            ["end_session_endpoint"] = Authority + EndSessionPath,
            ["jwks_uri"] = Authority + "/.well-known/jwks",
            ["response_types_supported"] = new[] { "code" },
            ["subject_types_supported"] = new[] { "public" },
            ["id_token_signing_alg_values_supported"] = new[] { "RS256" },
            ["code_challenge_methods_supported"] = new[] { "S256" },
        };

    private object Keys()
    {
        var key = _rsa.ExportParameters(includePrivateParameters: false);
        return new
        {
            keys = new[]
            {
                new
                {
                    kty = "RSA",
                    use = "sig",
                    alg = "RS256",
                    kid = "stand-in",
                    n = Base64UrlEncoder.Encode(key.Modulus),
                    e = Base64UrlEncoder.Encode(key.Exponent),
                },
            },
        };
    }

    private async Task<HttpResponseMessage> RedeemAsync(
        HttpRequestMessage request,
        CancellationToken cancellationToken
    )
    {
        var form = QueryHelpers.ParseQuery(
            await request.Content!.ReadAsStringAsync(cancellationToken)
        );
        if (form["grant_type"] == "refresh_token")
        {
            return Refresh(form);
        }

        var code = form["code"].ToString();
        if (
            form["grant_type"] != "authorization_code"
            || form["client_id"] != ClientId
            || form["client_secret"] != ClientSecret
            || !_grants.Remove(code, out var grant)
            || form["redirect_uri"] != grant.RedirectUri
            || Challenge(form["code_verifier"].ToString()) != grant.CodeChallenge
        )
        {
            return Json(new { error = "invalid_grant" }, HttpStatusCode.BadRequest);
        }

        RedeemedCodes.Add(code);
        _session = new Session(SubjectOf(grant.Email), grant.Email);
        IdToken = IssueIdToken(_session, grant.Nonce, _rsa);
        return IssueTokens();
    }

    private HttpResponseMessage Refresh(Dictionary<string, StringValues> form)
    {
        if (
            RefusesRefreshTokens
            || form["client_id"] != ClientId
            || form["client_secret"] != ClientSecret
            || form["refresh_token"] != RefreshToken
        )
        {
            return Json(new { error = "invalid_grant" }, HttpStatusCode.BadRequest);
        }

        Refreshes++;
        var session = _session!;
        IdToken = IssueIdToken(
            IssuesRefreshedIdTokensForAnotherSubject
                ? session with
                {
                    Subject = Guid.NewGuid().ToString(),
                }
                : session,
            nonce: null,
            SignsRefreshedIdTokensWithAnotherKey ? _otherRsa : _rsa
        );
        return IssueTokens();
    }

    private HttpResponseMessage IssueTokens()
    {
        AccessToken = "access-token-" + Guid.NewGuid().ToString("N");
        RefreshToken = "refresh-token-" + Guid.NewGuid().ToString("N");
        return Json(
            new
            {
                access_token = AccessToken,
                token_type = "Bearer",
                expires_in = (int)AccessTokenLifetime.TotalSeconds,
                refresh_token = RefreshToken,
                id_token = IdToken,
            }
        );
    }

    private string SubjectOf(string email)
    {
        if (!_subjects.TryGetValue(email, out var subject))
        {
            subject = Guid.NewGuid().ToString();
            _subjects[email] = subject;
        }

        return subject;
    }

    // Valid from the real time, for an hour, by the handler's defaults, since the BFF's
    // token validation reads the real clock. A refresh's has no nonce, as OIDC Core's
    // section 12.2 allows, since no authorization request sent one.
    private static string IssueIdToken(Session session, string? nonce, RSA key)
    {
        var claims = new Dictionary<string, object>
        {
            ["sub"] = session.Subject,
            ["email"] = session.Email,
            ["email_verified"] = true,
        };
        if (nonce is not null)
        {
            claims["nonce"] = nonce;
        }

        return new JsonWebTokenHandler().CreateToken(
            new SecurityTokenDescriptor
            {
                Issuer = Issuer,
                Audience = ClientId,
                Claims = claims,
                SigningCredentials = new SigningCredentials(
                    new RsaSecurityKey(key) { KeyId = "stand-in" },
                    SecurityAlgorithms.RsaSha256
                ),
            }
        );
    }

    private static string Challenge(string verifier) =>
        Base64UrlEncoder.Encode(SHA256.HashData(Encoding.ASCII.GetBytes(verifier)));

    private static HttpResponseMessage Json(
        object body,
        HttpStatusCode status = HttpStatusCode.OK
    ) => new(status) { Content = JsonContent.Create(body) };

    private sealed record Session(string Subject, string Email);

    private sealed record Grant(
        string Nonce,
        string CodeChallenge,
        string RedirectUri,
        string Email
    );
}
