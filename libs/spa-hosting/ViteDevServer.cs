using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Yarp.ReverseProxy.Transforms;

namespace B2cStarter.SpaHosting;

/// <summary>
/// Forwards what the host doesn't serve itself to the Vite dev server, in Development
/// only. The browser talks only to the host, as it does when deployed, so that its
/// cookies and its Content Security Policy apply locally too. Vite's hot reload
/// connects to the host its client was loaded from, so its WebSocket comes through here.
/// </summary>
internal static class ViteDevServer
{
    public static WebApplicationBuilder AddViteDevServer(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedOptions<ViteDevServerOptions>(
            builder.Configuration.GetSection(ViteDevServerOptions.SectionName)
        );
        builder.Services.AddHttpForwarder();

        return builder;
    }

    public static WebApplication MapViteDevServer(this WebApplication app)
    {
        var url = app.Services.GetRequiredService<IOptions<ViteDevServerOptions>>().Value.Url;

        // Only on what comes from the dev server, as outside Development only the SPA's
        // page gets them, so that the host's own endpoints keep the service defaults'
        // stricter headers. YARP runs a response transform even when the dev server
        // didn't answer, and the problem that the host answers with then keeps them too.
        app.MapForwarder(
            "{**path}",
            url,
            transforms =>
                transforms.AddResponseTransform(transform =>
                {
                    if (transform.ProxyResponse is null)
                    {
                        return ValueTask.CompletedTask;
                    }

                    PageSecurityHeaders.Set(
                        transform.HttpContext.Response,
                        PageSecurityHeaders.ContentSecurityPolicyForDevelopment
                    );
                    return ValueTask.CompletedTask;
                })
        );

        return app;
    }
}
