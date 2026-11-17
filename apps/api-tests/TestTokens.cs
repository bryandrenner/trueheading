using System.Security.Cryptography;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using OpenIddict.Abstractions;
using OpenIddict.Validation;

namespace B2cStarter.Api.Tests;

/// <summary>
/// Issues access tokens as the identity host does, signed with a key of the tests' own,
/// which <see cref="ApiFactory"/> has the API trust. Each argument that a test leaves out
/// makes a token that the API accepts, once <see cref="Trust"/> has it trust them.
/// </summary>
/// <remarks>
/// The API's database tests, in <c>apps/api-database-tests</c>, compile this file too.
/// </remarks>
public static class TestTokens
{
    public const string Issuer = "https://auth.example.test/";
    public const string Subject = "0198f1a2-7b3c-7d4e-8f50-6a7b8c9d0e1f";
    public const string Email = "someone@example.test";

    /// <summary>Where the API's clock stands, in <see cref="ApiFactory"/>.</summary>
    public static readonly DateTimeOffset Now = new(2026, 10, 30, 12, 34, 56, TimeSpan.Zero);

    /// <summary>The key that the API trusts, as it would the identity host's.</summary>
    public static readonly SecurityKey SigningKey = NewKey();

    /// <summary>A key that the API doesn't trust, under the trusted key's ID.</summary>
    public static readonly SecurityKey UntrustedKey = NewKey();

    /// <summary>
    /// Has the API trust these tokens, rather than reading the identity host's discovery,
    /// so that a test needs no identity host.
    /// </summary>
    public static void Trust(IServiceCollection services) =>
        services.Configure<OpenIddictValidationOptions>(validation =>
            validation.Configuration = new OpenIddictConfiguration
            {
                Issuer = new Uri(Issuer),
                SigningKeys = { SigningKey },
            }
        );

    public static string Issue(
        string issuer = Issuer,
        string audience = AccessTokens.Audience,
        string subject = Subject,
        string? email = Email,
        DateTimeOffset? issuedAt = null,
        TimeSpan? lifetime = null,
        SecurityKey? key = null
    )
    {
        var issued = issuedAt ?? Now;
        var claims = new Dictionary<string, object> { ["sub"] = subject };
        if (email is not null)
        {
            claims["email"] = email;
        }

        return new JsonWebTokenHandler().CreateToken(
            new SecurityTokenDescriptor
            {
                TokenType = "at+jwt",
                Issuer = issuer,
                Audience = audience,
                IssuedAt = issued.UtcDateTime,
                NotBefore = issued.UtcDateTime,
                Expires = (issued + (lifetime ?? TimeSpan.FromMinutes(5))).UtcDateTime,
                Claims = claims,
                SigningCredentials = new SigningCredentials(
                    key ?? SigningKey,
                    SecurityAlgorithms.RsaSha256
                ),
            }
        );
    }

    private static RsaSecurityKey NewKey() => new(RSA.Create(2048)) { KeyId = "test" };
}
