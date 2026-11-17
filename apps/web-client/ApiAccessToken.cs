using System.Globalization;
using System.Net.Http.Headers;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication.OpenIdConnect;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.Net.Http.Headers;

namespace B2cStarter.WebClient;

/// <summary>
/// Has each call that the BFF forwards to the API act as the signed-in user, by attaching
/// their access token, from the session's cookie, on the server, so that the browser never
/// sees it. The access token lasts minutes, so once it's about to expire, this redeems the
/// refresh token for new ones at the identity host first, and keeps them in the cookie.
/// </summary>
/// <remarks>
/// A call from a browser that's signed out carries no access token, and the API decides
/// whether to answer it. So does a call whose refresh token the identity host refuses, such
/// as once its identity is deleted, and that ends the session, since it can't call the API
/// as the user again.
/// </remarks>
internal static partial class ApiAccessToken
{
    /// <summary>
    /// How long before an access token expires that it's refreshed, so that it doesn't
    /// expire on its way to the API.
    /// </summary>
    public static readonly TimeSpan RefreshMargin = TimeSpan.FromSeconds(30);

    // The names that the OpenID Connect handler saves the tokens under, as `SaveTokens`
    // does.
    private const string AccessTokenName = "access_token";
    private const string RefreshTokenName = "refresh_token";
    private const string ExpiresAtName = "expires_at";

    // The error with which the token endpoint refuses a refresh token, as RFC 6749 names it.
    private const string InvalidGrant = "invalid_grant";

    /// <summary>
    /// Replaces any <c>Authorization</c> header that the browser sent with the signed-in
    /// user's access token, refreshing it first if it's about to expire. If the identity
    /// host can't be reached to refresh it, this answers with a problem, which also stops
    /// YARP from forwarding the call.
    /// </summary>
    public static async ValueTask AttachAsync(HttpContext context, HttpRequestMessage call)
    {
        call.Headers.Remove(HeaderNames.Authorization);

        var session = await context.AuthenticateAsync(
            CookieAuthenticationDefaults.AuthenticationScheme
        );
        if (!session.Succeeded)
        {
            return;
        }

        var properties = session.Properties;
        var accessToken = properties.GetTokenValue(AccessTokenName);
        var now = context.RequestServices.GetRequiredService<TimeProvider>().GetUtcNow();
        if (accessToken is null || ExpiresAt(properties) - RefreshMargin <= now)
        {
            var refreshed = await RefreshAsync(context, properties, now);
            switch (refreshed)
            {
                case Refreshed.Failed:
                    await TypedResults
                        .Problem(
                            statusCode: StatusCodes.Status502BadGateway,
                            title: "The identity host couldn't refresh the access token."
                        )
                        .ExecuteAsync(context);
                    return;
                case Refreshed.Refused:
                    await context.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
                    return;
            }

            await context.SignInAsync(
                CookieAuthenticationDefaults.AuthenticationScheme,
                session.Principal,
                properties
            );
            accessToken = properties.GetTokenValue(AccessTokenName);
        }

        call.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
    }

    // Missing or unreadable, it's taken as expired, so that the token is refreshed.
    private static DateTimeOffset ExpiresAt(AuthenticationProperties properties) =>
        DateTimeOffset.TryParse(
            properties.GetTokenValue(ExpiresAtName),
            CultureInfo.InvariantCulture,
            DateTimeStyles.RoundtripKind,
            out var expiresAt
        )
            ? expiresAt
            : DateTimeOffset.MinValue;

    // Redeems the refresh token at the identity host's token endpoint, as the OpenID
    // Connect handler redeems a code: through its backchannel, as the same confidential
    // client. On success, it puts the new tokens in `properties`, and starts the session's
    // idle timeout again, since a call is a use.
    private static async Task<Refreshed> RefreshAsync(
        HttpContext context,
        AuthenticationProperties properties,
        DateTimeOffset now
    )
    {
        var logger = context
            .RequestServices.GetRequiredService<ILoggerFactory>()
            .CreateLogger(nameof(ApiAccessToken));
        var refreshToken = properties.GetTokenValue(RefreshTokenName);
        if (refreshToken is null)
        {
            LogNoRefreshToken(logger);
            return Refreshed.Refused;
        }

        var oidc = context
            .RequestServices.GetRequiredService<IOptionsMonitor<OpenIdConnectOptions>>()
            .Get(OpenIdConnectDefaults.AuthenticationScheme);

        OpenIdConnectMessage tokens;
        try
        {
            var configuration = await oidc.ConfigurationManager!.GetConfigurationAsync(
                context.RequestAborted
            );
            using var request = new HttpRequestMessage(HttpMethod.Post, configuration.TokenEndpoint)
            {
                Content = new FormUrlEncodedContent(
                    new Dictionary<string, string>
                    {
                        [OpenIdConnectParameterNames.GrantType] =
                            OpenIdConnectGrantTypes.RefreshToken,
                        [OpenIdConnectParameterNames.RefreshToken] = refreshToken,
                        [OpenIdConnectParameterNames.ClientId] = oidc.ClientId!,
                        [OpenIdConnectParameterNames.ClientSecret] = oidc.ClientSecret!,
                    }
                ),
            };
            using var response = await oidc.Backchannel.SendAsync(request, context.RequestAborted);
            tokens = new OpenIdConnectMessage(
                await response.Content.ReadAsStringAsync(context.RequestAborted)
            );

            if (tokens.Error == InvalidGrant)
            {
                LogRefreshRefused(logger, tokens.ErrorDescription);
                return Refreshed.Refused;
            }

            if (!response.IsSuccessStatusCode || string.IsNullOrEmpty(tokens.AccessToken))
            {
                LogRefreshFailed(logger, (int)response.StatusCode, tokens.Error);
                return Refreshed.Failed;
            }
        }
        // Such as when the identity host can't be reached, or its answer isn't JSON. Only
        // the browser giving up on the call stops it from getting a problem.
        catch (Exception exception) when (!context.RequestAborted.IsCancellationRequested)
        {
            LogRefreshUnreachable(logger, exception);
            return Refreshed.Failed;
        }

        properties.UpdateTokenValue(AccessTokenName, tokens.AccessToken);
        if (!string.IsNullOrEmpty(tokens.RefreshToken))
        {
            properties.UpdateTokenValue(RefreshTokenName, tokens.RefreshToken);
        }

        var expiresIn = int.TryParse(
            tokens.ExpiresIn,
            NumberStyles.None,
            CultureInfo.InvariantCulture,
            out var seconds
        )
            ? TimeSpan.FromSeconds(seconds)
            : TimeSpan.Zero;
        properties.UpdateTokenValue(
            ExpiresAtName,
            (now + expiresIn).ToString("o", CultureInfo.InvariantCulture)
        );
        properties.IssuedUtc = null;
        properties.ExpiresUtc = null;

        return Refreshed.Succeeded;
    }

    [LoggerMessage(
        EventId = 3001,
        Level = LogLevel.Information,
        Message = "Ended the session, since the identity host refused its refresh token: {Reason}"
    )]
    private static partial void LogRefreshRefused(ILogger logger, string? reason);

    [LoggerMessage(
        EventId = 3002,
        Level = LogLevel.Warning,
        Message = "Couldn't refresh the access token, since the identity host answered {Status} {Error}."
    )]
    private static partial void LogRefreshFailed(ILogger logger, int status, string? error);

    [LoggerMessage(
        EventId = 3004,
        Level = LogLevel.Warning,
        Message = "Couldn't refresh the access token, since the identity host couldn't be reached."
    )]
    private static partial void LogRefreshUnreachable(ILogger logger, Exception exception);

    [LoggerMessage(
        EventId = 3003,
        Level = LogLevel.Warning,
        Message = "Ended the session, since it has no refresh token."
    )]
    private static partial void LogNoRefreshToken(ILogger logger);

    private enum Refreshed
    {
        Succeeded,
        Refused,
        Failed,
    }
}
