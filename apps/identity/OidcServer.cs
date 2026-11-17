using B2cStarter.IdentityStore;
using B2cStarter.ServiceDefaults;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using OpenIddict.Server;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace B2cStarter.Identity;

/// <summary>
/// The OIDC provider, through OpenIddict: discovery, the signing keys, and the
/// authorization code flow, with PKCE, refresh tokens, and signing out. Its clients, tokens, and
/// authorizations are kept in the identity database.
/// </summary>
internal static class OidcServer
{
    public const string AuthorizationPath = "/connect/authorize";
    public const string TokenPath = "/connect/token";
    public const string EndSessionPath = "/connect/endsession";

    /// <summary>The scopes that a client may ask for, besides <c>openid</c>.</summary>
    public static readonly string[] SupportedScopes = [Scopes.Email, Scopes.OfflineAccess];

    public static WebApplicationBuilder AddOidcServer(this WebApplicationBuilder builder)
    {
        var isDevelopment = builder.Environment.IsDevelopment();

        builder
            .Services.AddOpenIddict()
            .AddCore(core =>
                core.UseEntityFrameworkCore()
                    .UseDbContext<IdentityStoreDbContext>()
                    .ReplaceDefaultEntities<Guid>()
            )
            .AddServer(server =>
            {
                server
                    .SetAuthorizationEndpointUris(AuthorizationPath)
                    .SetTokenEndpointUris(TokenPath)
                    .SetEndSessionEndpointUris(EndSessionPath)
                    .AllowAuthorizationCodeFlow()
                    .RequireProofKeyForCodeExchange()
                    .AllowRefreshTokenFlow()
                    .RegisterScopes(SupportedScopes)
                    // `plain` would let whoever intercepts a code redeem it with the
                    // challenge itself, which travels in the authorization request.
                    .Configure(options =>
                        options.CodeChallengeMethods.Remove(CodeChallengeMethods.Plain)
                    );

                // The endpoints' own handlers decide who's signed in, in OidcEndpoints.
                var aspNetCore = server
                    .UseAspNetCore()
                    .EnableAuthorizationEndpointPassthrough()
                    .EnableTokenEndpointPassthrough()
                    .EnableEndSessionEndpointPassthrough();

                if (isDevelopment)
                {
                    // Created once, in the current user's certificate store, and reused,
                    // so that tokens survive a restart.
                    server
                        .AddDevelopmentSigningCertificate()
                        .AddDevelopmentEncryptionCertificate();

                    // The AppHost's health checks and the cross-host tests call each
                    // host's `http` endpoint, since the HTTPS development certificate
                    // isn't trusted on Linux. Deployed, TLS ends at the load balancer,
                    // which the live epic forwards.
                    aspNetCore.DisableTransportSecurityRequirement();
                }
            });

        if (!isDevelopment)
        {
            builder.AddCertificatesFromConfiguration();
        }

        return builder;
    }

    // Read from validated options when OpenIddict's options are first built, so that
    // missing or broken certificates stop the host at startup, naming the setting.
    private static void AddCertificatesFromConfiguration(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedOptions<OidcCertificateOptions>(
            builder.Configuration.GetSection(OidcCertificateOptions.SectionName)
        );
        builder
            .Services.AddOptions<OpenIddictServerOptions>()
            .Configure<IOptions<OidcCertificateOptions>>(
                (server, certificates) =>
                {
                    // The same algorithms as OpenIddict's `AddSigningCertificate` and
                    // `AddEncryptionCertificate` choose for an RSA key.
                    var signing = new X509SecurityKey(
                        OidcCertificateOptions.Load(certificates.Value.Signing)
                    );
                    server.SigningCredentials.Add(
                        new SigningCredentials(signing, SecurityAlgorithms.RsaSha256)
                    );

                    var encryption = new X509SecurityKey(
                        OidcCertificateOptions.Load(certificates.Value.Encryption)
                    );
                    server.EncryptionCredentials.Add(
                        new EncryptingCredentials(
                            encryption,
                            SecurityAlgorithms.RsaOAEP,
                            SecurityAlgorithms.Aes256CbcHmacSha512
                        )
                    );
                }
            );
    }
}
