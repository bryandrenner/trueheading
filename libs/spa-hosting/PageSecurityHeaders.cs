using Microsoft.AspNetCore.Http;
using Microsoft.Net.Http.Headers;

namespace B2cStarter.SpaHosting;

/// <summary>
/// What a page needs in place of the headers that the service defaults send, which
/// are for a host that serves data, and so would stop a page from loading anything.
/// The service defaults add whichever others a response doesn't set.
/// </summary>
internal static class PageSecurityHeaders
{
    // The same as the public website's.
    private const string PermissionsPolicy =
        "camera=(), geolocation=(), microphone=(), payment=(), usb=()";

    /// <summary>
    /// For the production build, which loads only its own files. React Aria adds
    /// <c>style</c> elements as it runs, such as to set a pressable element's
    /// <c>touch-action</c>, and gives them the nonce it finds in the page.
    /// </summary>
    /// <param name="styleNonce">New for each response.</param>
    public static string ContentSecurityPolicyForBuild(string styleNonce) =>
        ContentSecurityPolicy(
            scriptSources: "'self'",
            styleSources: $"'self' 'nonce-{styleNonce}'",
            imageAndFontSources: "'self'",
            connectSources: "'self'"
        );

    /// <summary>
    /// For Development only. The Vite dev server's React Refresh preamble is an inline
    /// script, it adds each stylesheet as a <c>style</c> element, and it inlines small
    /// assets. Its hot reload connects through the host, but <c>dotnet watch</c> adds a
    /// script to each page that connects to a port of its own on <c>localhost</c>, to
    /// refresh the page when the host restarts.
    /// </summary>
    public static string ContentSecurityPolicyForDevelopment { get; } =
        ContentSecurityPolicy(
            scriptSources: "'self' 'unsafe-inline'",
            styleSources: "'self' 'unsafe-inline'",
            imageAndFontSources: "'self' data:",
            connectSources: "'self' ws://localhost:* wss://localhost:*"
        );

    public static void Set(HttpResponse response, string contentSecurityPolicy)
    {
        response.Headers[HeaderNames.ContentSecurityPolicy] = contentSecurityPolicy;
        response.Headers["Permissions-Policy"] = PermissionsPolicy;
    }

    private static string ContentSecurityPolicy(
        string scriptSources,
        string styleSources,
        string imageAndFontSources,
        string connectSources
    ) =>
        $"default-src 'none'; script-src {scriptSources}; style-src {styleSources}; img-src {imageAndFontSources}; font-src {imageAndFontSources}; connect-src {connectSources}; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
}
