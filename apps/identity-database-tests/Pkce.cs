using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;

namespace B2cStarter.Identity.Database.Tests;

/// <summary>
/// A PKCE verifier and its S256 challenge, as a client makes them for each sign-in
/// (RFC 7636).
/// </summary>
internal sealed record Pkce(string Verifier, string Challenge)
{
    public static Pkce New()
    {
        var verifier = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
        var challenge = Base64Url.EncodeToString(
            SHA256.HashData(Encoding.ASCII.GetBytes(verifier))
        );
        return new Pkce(verifier, challenge);
    }
}
