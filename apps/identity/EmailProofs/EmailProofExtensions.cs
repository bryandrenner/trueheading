using System.Threading.RateLimiting;
using B2cStarter.Email;
using B2cStarter.ServiceDefaults;

namespace B2cStarter.Identity.EmailProofs;

internal static class EmailProofExtensions
{
    /// <summary>
    /// Adds what every email proof uses: its options, the email sender, and the rate
    /// limiter, to which each adds a policy of its own. Call it before the flows that
    /// prove an email, such as <c>AddEmailSignIn</c>.
    /// </summary>
    public static WebApplicationBuilder AddEmailProofs(this WebApplicationBuilder builder)
    {
        // Here, so that a host that can't compare emails stops before it serves anyone.
        EmailAddress.EnsureNormalizationWorks();

        builder.Services.AddValidatedOptions<EmailProofOptions>(
            builder.Configuration.GetSection(EmailProofOptions.SectionName)
        );
        builder.Services.AddEmail(builder.Configuration.GetSection(EmailOptions.SectionName));

        // A rejection gets a `tooManyRequests` problem from the service defaults' status
        // code pages.
        builder.Services.AddRateLimiter(limiter =>
        {
            limiter.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            limiter.OnRejected = (rejection, _) =>
            {
                if (rejection.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                {
                    EmailProofLimits.SetRetryAfter(rejection.HttpContext.Response, retryAfter);
                }

                return ValueTask.CompletedTask;
            };
        });

        return builder;
    }
}
