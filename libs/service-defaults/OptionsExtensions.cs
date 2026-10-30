using System.Diagnostics.CodeAnalysis;
using System.Reflection;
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
        var options = services.AddOptions<TOptions>().Bind(configuration).ValidateDataAnnotations();
        if (!IsGeneratingOpenApiDocuments)
        {
            options.ValidateOnStart();
        }

        return services;
    }

    // The build's OpenAPI document generator starts the host only to read its
    // documents, without the settings that a running host gets, so validating
    // them at startup would fail the build. The options are still validated
    // when first used. See
    // https://learn.microsoft.com/aspnet/core/fundamentals/openapi/aspnetcore-openapi#customize-run-time-behavior-during-build-time-document-generation
    private static bool IsGeneratingOpenApiDocuments =>
        Assembly.GetEntryAssembly()?.GetName().Name == "GetDocument.Insider";
}
