using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace B2cStarter.SpaHosting;

/// <summary>
/// Forwards what the host doesn't serve itself to the Vite dev server, in Development
/// only. The browser talks only to the host, as it does when deployed, so that its
/// cookies and its Content Security Policy apply locally too. Vite's hot reload
/// connects to the host its client was loaded from, so its WebSocket comes through here.
/// </summary>
internal static class ViteDevServer
{
    public static void AddViteDevServer(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedOptions<ViteDevServerOptions>(
            builder.Configuration.GetSection("ViteDevServer")
        );
        builder.Services.AddHttpForwarder();
    }

    public static void MapViteDevServer(this WebApplication app)
    {
        var url = app.Services.GetRequiredService<IOptions<ViteDevServerOptions>>().Value.Url;

        // On starting, as the service defaults do, so that it survives a failed
        // request's response being cleared. Being registered later, this runs before
        // theirs, which leaves what's already set.
        app.Use(
            (context, next) =>
            {
                context.Response.OnStarting(() =>
                {
                    PageSecurityHeaders.Set(
                        context.Response,
                        PageSecurityHeaders.ContentSecurityPolicyForDevelopment
                    );
                    return Task.CompletedTask;
                });

                return next(context);
            }
        );

        app.MapForwarder("{**path}", url);
    }
}
