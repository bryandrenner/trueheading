using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;
using Yarp.ReverseProxy.Transforms;
using Yarp.ReverseProxy.Transforms.Builder;

namespace B2cStarter.WebClient;

/// <summary>
/// Forwards the SPA's calls to the API, so that the browser talks only to the BFF. A call
/// keeps the API's path, under <c>/api</c>, which keeps it apart from the SPA's own routes,
/// and carries the signed-in user's access token, through <see cref="ApiAccessToken"/>.
/// </summary>
internal static class ApiForwarder
{
    private const string PathPrefix = "/api";

    public static WebApplicationBuilder AddApiForwarder(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedOptions<ApiOptions>(
            builder.Configuration.GetSection(ApiOptions.SectionName)
        );
        builder.Services.AddHttpForwarder();

        return builder;
    }

    public static WebApplication MapApiForwarder(this WebApplication app)
    {
        var url = app.Services.GetRequiredService<IOptions<ApiOptions>>().Value.Url;

        // For what runs the API, such as its load balancer, rather than for a browser.
        // Routing prefers these to the route below, which matches every path.
        app.Map($"{PathPrefix}{ServiceDefaultsExtensions.HealthPath}", NotFound);
        app.Map($"{PathPrefix}{ServiceDefaultsExtensions.AlivePath}", NotFound);

        // Every other path, rather than a list of the API's resources, which each new one
        // would have to join. The API authorizes each call, and answers an unknown path.
        app.MapForwarder($"{PathPrefix}/{{**path}}", url, Forward);

        return app;
    }

    private static NotFound NotFound() => TypedResults.NotFound();

    private static void Forward(TransformBuilderContext transforms)
    {
        // A transform that starts a response stops the request from being forwarded, so
        // the check guards exactly what's forwarded, rather than a separate list of
        // paths, which could drift from it.
        transforms.AddRequestTransform(transform =>
            AntiforgeryProtection.RejectUnlessValidAsync(transform.HttpContext)
        );
        transforms.AddPathRemovePrefix(PathPrefix);

        // The BFF's cookies are for the BFF. The API authorizes a call by its token, which
        // the BFF attaches itself.
        transforms.AddRequestHeaderRemove(HeaderNames.Cookie);
        transforms.AddRequestTransform(transform =>
            ApiAccessToken.AttachAsync(transform.HttpContext, transform.ProxyRequest)
        );
    }
}
