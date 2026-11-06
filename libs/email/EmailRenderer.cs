using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.Extensions.Logging;

namespace B2cStarter.Email;

/// <summary>
/// Renders an email template, with Blazor's <see cref="HtmlRenderer"/>, into the parts of
/// an email.
/// </summary>
internal sealed class EmailRenderer(IServiceProvider services, ILoggerFactory loggerFactory)
{
    public async Task<RenderedEmail> RenderAsync<TTemplate, TModel>(TModel model)
        where TTemplate : EmailTemplate<TModel>
        where TModel : notnull
    {
        await using var renderer = new HtmlRenderer(services, loggerFactory);

        return await renderer.Dispatcher.InvokeAsync(async () =>
        {
            // The layout hands the template it wraps to this, so that its subject and
            // plain-text part come from the same instance as its HTML.
            var capture = new EmailCapture();
            var html = await renderer.RenderComponentAsync<CascadingValue<EmailCapture>>(
                ParameterView.FromDictionary(
                    new Dictionary<string, object?>
                    {
                        [nameof(CascadingValue<>.Value)] = capture,
                        [nameof(CascadingValue<>.IsFixed)] = true,
                        [nameof(CascadingValue<>.ChildContent)] = Template<TTemplate, TModel>(
                            model
                        ),
                    }
                )
            );

            var template =
                capture.Template
                ?? throw new InvalidOperationException(
                    $"{typeof(TTemplate).Name} renders no {nameof(EmailLayout)}, which every email template renders around its body."
                );
            return new RenderedEmail(template.Subject, html.ToHtmlString(), template.PlainText);
        });
    }

    private static RenderFragment Template<TTemplate, TModel>(TModel model)
        where TTemplate : EmailTemplate<TModel>
        where TModel : notnull =>
        builder =>
        {
            builder.OpenComponent<TTemplate>(0);
            builder.AddComponentParameter(1, nameof(EmailTemplate<>.Model), model);
            builder.CloseComponent();
        };
}

/// <summary>An email's parts, ready to send.</summary>
internal sealed record RenderedEmail(string Subject, string Html, string PlainText);

/// <summary>
/// Where <see cref="EmailLayout"/> leaves the template it wraps, for
/// <see cref="EmailRenderer"/> to read.
/// </summary>
internal sealed class EmailCapture
{
    public EmailTemplate? Template { get; set; }
}
