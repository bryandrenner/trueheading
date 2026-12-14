using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace B2cStarter.Identity.Oidc;

/// <summary>
/// The certificates whose keys sign and encrypt the tokens that the identity host
/// issues, outside Development, where development certificates are used instead. Each
/// is a PKCS #12 file, with its private key and no password, in base64, such as from a
/// secret.
/// </summary>
/// <remarks>
/// They're two, rather than one, since a key should serve one purpose. Every instance
/// must have the same ones, so that a token that one issues, another accepts.
/// </remarks>
internal sealed class OidcCertificateOptions
{
    public const string SectionName = "OidcCertificates";

    [Required(
        ErrorMessage = "Set OidcCertificates__Signing to the certificate that signs tokens, as base64 PKCS #12."
    )]
    [Pkcs12WithPrivateKey]
    public string Signing { get; set; } = "";

    [Required(
        ErrorMessage = "Set OidcCertificates__Encryption to the certificate that encrypts tokens, as base64 PKCS #12."
    )]
    [Pkcs12WithPrivateKey]
    public string Encryption { get; set; } = "";

    /// <summary>
    /// Reads a certificate, such as <see cref="Signing"/>, that has passed validation.
    /// </summary>
    /// <remarks>
    /// On Linux, as in the image, its key stays in memory. macOS can't load one that
    /// way, so it's left to the platform's default.
    /// </remarks>
    public static X509Certificate2 Load(string base64) =>
        X509CertificateLoader.LoadPkcs12(Convert.FromBase64String(base64), password: null);

    /// <summary>
    /// Fails a value that isn't a base64 PKCS #12 file with a private key, naming the
    /// setting, rather than letting the host fail later with a cryptographic error.
    /// </summary>
    [AttributeUsage(AttributeTargets.Property)]
    private sealed class Pkcs12WithPrivateKeyAttribute : ValidationAttribute
    {
        protected override ValidationResult? IsValid(object? value, ValidationContext context)
        {
            if (value is not string { Length: > 0 } base64)
            {
                // `Required` reports a missing value.
                return ValidationResult.Success;
            }

            var setting = $"{SectionName}__{context.MemberName}";
            try
            {
                using var certificate = Load(base64);
                return certificate.HasPrivateKey
                    ? ValidationResult.Success
                    : new ValidationResult($"{setting} has no private key.");
            }
            catch (Exception exception)
                when (exception is FormatException or CryptographicException)
            {
                return new ValidationResult(
                    $"{setting} isn't a PKCS #12 file without a password, in base64."
                );
            }
        }
    }
}
