using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.Extensions.Options;

namespace B2cStarter.Identity.EmailProofs;

/// <summary>What bounds how often an email proof can be asked for, over HTTP.</summary>
internal static class EmailProofLimits
{
    /// <summary>
    /// Limits a client's IP to <see cref="EmailProofOptions.RequestsPerIpPerHour"/>, in
    /// each policy that uses it.
    /// </summary>
    /// <remarks>
    /// Each instance counts its own. Behind a load balancer, the client's IP comes from
    /// forwarded headers, which the live epic sets up.
    /// </remarks>
    public static RateLimitPartition<string> PerIpPartition(HttpContext context) =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = context
                    .RequestServices.GetRequiredService<IOptions<EmailProofOptions>>()
                    .Value.RequestsPerIpPerHour,
                Window = TimeSpan.FromHours(1),
                QueueLimit = 0,
            }
        );

    public static void SetRetryAfter(HttpResponse response, TimeSpan retryAfter) =>
        response.Headers.RetryAfter = ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(
            CultureInfo.InvariantCulture
        );
}
