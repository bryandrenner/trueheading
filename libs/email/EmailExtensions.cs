using B2cStarter.ServiceDefaults;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace B2cStarter.Email;

public static class EmailExtensions
{
    /// <summary>
    /// Registers <see cref="IEmailSender"/>, with its <see cref="EmailOptions"/> bound to
    /// <paramref name="configuration"/>, and validated when the host starts. It needs a
    /// <see cref="TimeProvider"/>, which the service defaults register.
    /// </summary>
    /// <example>
    /// <code>
    /// builder.AddServiceDefaults();
    /// builder.Services.AddEmail(builder.Configuration.GetSection(EmailOptions.SectionName));
    /// </code>
    /// </example>
    public static IServiceCollection AddEmail(
        this IServiceCollection services,
        IConfiguration configuration
    )
    {
        services.AddValidatedOptions<EmailOptions>(configuration);
        services.AddLocalization();
        services.AddSingleton<EmailRenderer>();
        services.AddSingleton<IEmailSender, SmtpEmailSender>();

        return services;
    }
}
