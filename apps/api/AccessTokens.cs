using System.Security.Claims;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;
using OpenIddict.Abstractions;
using OpenIddict.Validation;
using OpenIddict.Validation.AspNetCore;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace B2cStarter.Api;

/// <summary>
/// Who's calling: the user whose access token a call carries, which a BFF attaches on the
/// server. The API accepts only an access token that the identity host issued for it,
/// checking its issuer, audience, signature, and lifetime, with the public keys from the
/// identity host's discovery. Every operation requires one, unless it's marked anonymous
/// with <c>AllowAnonymous</c>. Other callers get a <c>401</c> problem.
/// </summary>
internal static class AccessTokens
{
    /// <summary>
    /// The audience that the identity host issues every access token for, as
    /// <c>OidcServer.ApiAudience</c> says in <c>apps/identity</c>.
    /// </summary>
    public const string Audience = "api";

    public static WebApplicationBuilder AddAccessTokens(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedOptions<OidcOptions>(
            builder.Configuration.GetSection(OidcOptions.SectionName)
        );

        builder
            .Services.AddOpenIddict()
            .AddValidation(validation =>
            {
                validation.AddAudiences(Audience);
                validation.UseSystemNetHttp();
                validation.UseAspNetCore();
            });
        builder
            .Services.AddOptions<OpenIddictValidationOptions>()
            .Configure<IOptions<OidcOptions>>(
                (validation, oidc) => validation.Issuer = new Uri(oidc.Value.Authority)
            );

        builder.Services.AddAuthentication(
            OpenIddictValidationAspNetCoreDefaults.AuthenticationScheme
        );

        // So that an operation that says nothing about who may call it still requires a
        // signed-in caller, as does any path that no operation serves.
        builder
            .Services.AddAuthorizationBuilder()
            .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());

        return builder;
    }

    /// <summary>The subject of the caller's access token: their identity's ID.</summary>
    // The identity host gives every access token a subject, and OpenIddict refuses one
    // without, so its absence is a bug.
    public static string SubjectOf(ClaimsPrincipal caller) =>
        caller.GetClaim(Claims.Subject)
        ?? throw new InvalidOperationException("The access token names no subject.");
}
