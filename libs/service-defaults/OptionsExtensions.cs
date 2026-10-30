using System.Diagnostics.CodeAnalysis;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace B2cStarterRepo.ServiceDefaults;

public static class OptionsExtensions
{
    /// <summary>
    /// Binds <typeparamref name="TOptions"/> to <paramref name="configuration"/>,
    /// and validates its data annotations when the host starts, so that a
    /// missing or invalid setting stops the host before it serves a request.
    /// </summary>
    /// <example>
    /// <code>
    /// public sealed class MailOptions
    /// {
    ///     [Required]
    ///     public string SmtpHost { get; set; } = "";
    /// }
    ///
    /// builder.Services.AddValidatedOptions&lt;MailOptions&gt;(builder.Configuration.GetSection("Mail"));
    /// </code>
    /// </example>
    public static IServiceCollection AddValidatedOptions<
        [DynamicallyAccessedMembers(DynamicallyAccessedMemberTypes.All)] TOptions
    >(this IServiceCollection services, IConfiguration configuration)
        where TOptions : class
    {
        services
            .AddOptions<TOptions>()
            .Bind(configuration)
            .ValidateDataAnnotations()
            .ValidateOnStart();

        return services;
    }
}
