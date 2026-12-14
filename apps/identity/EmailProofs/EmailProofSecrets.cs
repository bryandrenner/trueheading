using System.Buffers.Text;
using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace B2cStarter.Identity.EmailProofs;

/// <summary>
/// The secrets of one request to prove an email, such as to sign in: the link's token and
/// the code, which the email carries, and the browser binding, which the asking browser
/// keeps in a cookie. Only their hashes are stored.
/// </summary>
internal sealed record EmailProofSecrets(string LinkToken, string Code, string BrowserBinding)
{
    public const int CodeLength = 6;

    // 256 bits, so that guessing one is hopeless however many guesses are made.
    private const int TokenBytes = 32;

    public static EmailProofSecrets New() =>
        new(
            RandomToken(),
            RandomNumberGenerator
                .GetInt32(0, (int)Math.Pow(10, CodeLength))
                .ToString($"D{CodeLength}", CultureInfo.InvariantCulture),
            RandomToken()
        );

    /// <summary>
    /// Reads a code as a person may type it, such as with spaces between its digits.
    /// </summary>
    public static bool TryParseCode(string? input, [NotNullWhen(true)] out string? code)
    {
        code = input is null
            ? null
            : string.Concat(input.Where(character => !char.IsWhiteSpace(character)));

        return code is { Length: CodeLength } && code.All(char.IsAsciiDigit);
    }

    public static byte[] HashLinkToken(string linkToken) => Sha256(linkToken);

    public static byte[] HashBrowserBinding(string browserBinding) => Sha256(browserBinding);

    /// <summary>
    /// Keyed by the browser binding, which only the asking browser holds, and which is
    /// stored only as a hash, so that a copy of the table can't be used to find a code by
    /// trying each of its million values.
    /// </summary>
    public static byte[] HashCode(string code, string browserBinding) =>
        HMACSHA256.HashData(Encoding.UTF8.GetBytes(browserBinding), Encoding.UTF8.GetBytes(code));

    /// <summary>Compares two hashes in a time that doesn't depend on where they differ.</summary>
    public static bool Matches(byte[] expected, byte[] actual) =>
        CryptographicOperations.FixedTimeEquals(expected, actual);

    private static string RandomToken() =>
        Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(TokenBytes));

    private static byte[] Sha256(string value) => SHA256.HashData(Encoding.UTF8.GetBytes(value));
}
