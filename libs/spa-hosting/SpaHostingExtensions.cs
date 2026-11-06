using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Hosting;

namespace B2cStarter.SpaHosting;

/// <summary>
/// Serves a host's SPA, so that the browser talks only to that host, whose cookies and
/// Content Security Policy apply. In Development, it forwards to the SPA's Vite dev
/// server, at <c>ViteDevServer__Url</c>. Outside Development, it serves the SPA's
/// production build, from the web root, which the host's image publishes through
/// <c>SpaBuild.targets</c>.
/// </summary>
/// <example>
/// <code>
/// builder.AddServiceDefaults();
/// builder.AddSpaHosting();
///
/// var app = builder.Build();
/// app.UseServiceDefaults();
/// app.MapGet("/bff/something", ...);
/// app.MapSpa();
/// </code>
/// </example>
public static class SpaHostingExtensions
{
    /// <summary>
    /// In Development, binds <see cref="ViteDevServerOptions"/>, validated when the host
    /// starts. Outside Development, it needs nothing.
    /// </summary>
    public static WebApplicationBuilder AddSpaHosting(this WebApplicationBuilder builder)
    {
        ArgumentNullException.ThrowIfNull(builder);

        if (builder.Environment.IsDevelopment())
        {
            builder.AddViteDevServer();
        }

        return builder;
    }

    /// <summary>
    /// Gives the SPA every path that the host doesn't serve itself, so it goes after the
    /// host's own endpoints and middleware.
    /// </summary>
    /// <exception cref="InvalidOperationException">
    /// Outside Development, the web root has no production build.
    /// </exception>
    public static WebApplication MapSpa(this WebApplication app)
    {
        ArgumentNullException.ThrowIfNull(app);

        if (app.Environment.IsDevelopment())
        {
            app.MapViteDevServer();
        }
        else
        {
            app.MapSpaBuild();
        }

        return app;
    }
}
