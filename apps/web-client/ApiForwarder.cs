using B2cStarter.ServiceDefaults;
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

    /// <summary>
    /// The root of each of the API's paths that the SPA calls: its internal operations,
    /// and each resource of its public ones. Add a new public resource here.
    /// </summary>
    private static readonly IReadOnlyList<string> ForwardedPaths = ["/internal", "/business-items"];

    public static void AddApiForwarder(this WebApplicationBuilder builder)
    {
        builder.Services.AddValidatedOptions<ApiOptions>(builder.Configuration.GetSection("Api"));
        builder.Services.AddHttpForwarder();
    }

    public static void MapApiForwarder(this WebApplication app)
    {
        var url = app.Services.GetRequiredService<IOptions<ApiOptions>>().Value.Url;

        // Only the operations that the SPA's clients know, rather than everything under
        // the API's root, so that the browser can't reach what the API serves only for
        // its load balancer, such as `/health`.
        foreach (var path in ForwardedPaths)
        {
            app.MapForwarder($"{PathPrefix}{path}/{{**path}}", url, Forward);
        }
    }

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
