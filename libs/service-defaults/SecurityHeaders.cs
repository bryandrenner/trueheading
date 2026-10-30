using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Hosting;
using Microsoft.Net.Http.Headers;

namespace B2cStarterRepo.ServiceDefaults;

/// <summary>
/// Restrictive response headers, for a host that serves data rather than
/// pages. A browser that renders a response anyway may run, load, and frame
/// nothing, and no cache may keep it. See OWASP's
/// <see href="https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html#security-headers">
/// REST security headers</see>.
/// </summary>
internal static class SecurityHeaders
{
    private static readonly (string Name, string Value)[] Restrictive =
    [
        (
            HeaderNames.ContentSecurityPolicy,
            "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
        ),
        (HeaderNames.XContentTypeOptions, "nosniff"),
        (HeaderNames.XFrameOptions, "DENY"),
        ("Referrer-Policy", "no-referrer"),
        ("Cross-Origin-Opener-Policy", "same-origin"),
        ("Cross-Origin-Resource-Policy", "same-origin"),
        (HeaderNames.CacheControl, "no-store"),
    ];

    // The same as the public website's. Not sent in Development, since a
    // browser would then insist on HTTPS for every port on `localhost`, such
    // as the Astro dev server's.
    private static readonly (string Name, string Value) StrictTransportSecurity = (
        HeaderNames.StrictTransportSecurity,
        "max-age=31536000; includeSubDomains"
    );

    /// <summary>
    /// Adds each header to every response that doesn't already set it, so an
    /// endpoint, or a host that serves pages, can loosen one where it must.
    /// </summary>
    public static IApplicationBuilder UseSecurityHeaders(
        this IApplicationBuilder app,
        IHostEnvironment environment
    )
    {
        (string Name, string Value)[] headers = environment.IsDevelopment()
            ? Restrictive
            : [.. Restrictive, StrictTransportSecurity];

        return app.Use(
            (context, next) =>
            {
                // On starting, rather than now, so that the headers survive
                // the exception handler clearing the response.
                context.Response.OnStarting(() =>
                {
                    foreach (var (name, value) in headers)
                    {
                        context.Response.Headers.TryAdd(name, value);
                    }

                    return Task.CompletedTask;
                });

                return next(context);
            }
        );
    }
}
