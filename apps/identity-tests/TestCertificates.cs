using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// Throwaway certificates, in the form that <c>OidcCertificates__Signing</c> and
/// <c>OidcCertificates__Encryption</c> take outside Development.
/// </summary>
internal static class TestCertificates
{
    /// <summary>A new self-signed RSA certificate, with its key, as base64 PKCS #12.</summary>
    public static string NewBase64Pkcs12(string subject)
    {
        using var certificate = New(subject);
        return Convert.ToBase64String(certificate.Export(X509ContentType.Pkcs12));
    }

    /// <summary>The same, without its private key.</summary>
    public static string NewBase64WithoutPrivateKey(string subject)
    {
        using var certificate = New(subject);
        using var publicOnly = X509CertificateLoader.LoadCertificate(certificate.RawData);
        return Convert.ToBase64String(publicOnly.Export(X509ContentType.Pkcs12));
    }

    private static X509Certificate2 New(string subject)
    {
        using var key = RSA.Create(2048);
        var request = new CertificateRequest(
            $"CN={subject}",
            key,
            HashAlgorithmName.SHA256,
            RSASignaturePadding.Pkcs1
        );
        // Valid for long enough either side of any test run that no clock is needed.
        return request.CreateSelfSigned(
            new DateTimeOffset(2000, 1, 1, 0, 0, 0, TimeSpan.Zero),
            new DateTimeOffset(2100, 1, 1, 0, 0, 0, TimeSpan.Zero)
        );
    }
}
