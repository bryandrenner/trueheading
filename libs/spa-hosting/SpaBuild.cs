using System.Security.Cryptography;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Net.Http.Headers;

namespace B2cStarter.SpaHosting;

/// <summary>
/// Serves the SPA's production build, from the web root, outside Development.
/// </summary>
internal static class SpaBuild
{
    private const string DocumentName = "index.html";
    private const string DocumentPath = "/" + DocumentName;
    private const string HeadTag = "<head>";

    // Vite puts a hash of its content in each of these files' names, so a change
    // to one is a new URL.
    private const string HashedAssetsPath = "/assets";
    private const string HashedAssetCacheControl = "public, max-age=31536000, immutable";

    /// <exception cref="InvalidOperationException">The build isn't in the web root.</exception>
    public static WebApplication MapSpaBuild(this WebApplication app)
    {
        var document = ReadDocument(app.Environment);

        // Before routing, so that a file wins over the routes below, which match
        // every path. The document is left to them, since each response needs its
        // own nonce.
        app.UseWhen(
            context => !context.Request.Path.Equals(DocumentPath),
            files =>
                files.UseStaticFiles(new StaticFileOptions { OnPrepareResponse = SetCacheControl })
        );
        app.UseRouting();

        // So that a browser, or a stale page, asking for a file that a newer build
        // replaced isn't given a page in place of a script.
        app.MapMethods(
            $"{HashedAssetsPath}/{{**path}}",
            [HttpMethods.Get, HttpMethods.Head],
            () => TypedResults.NotFound()
        );

        // Every other path may be one of the SPA's routes, even one with a dot in it,
        // such as a canonical ID, which is why this isn't `MapFallbackToFile`. Its
        // `nonfile` constraint would turn that route's reload into a 404.
        app.MapMethods(
            "{**path}",
            [HttpMethods.Get, HttpMethods.Head],
            (HttpResponse response) => ServeDocument(document, response)
        );

        return app;
    }

    private static ContentHttpResult ServeDocument(string document, HttpResponse response)
    {
        var styleNonce = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16));
        PageSecurityHeaders.Set(
            response,
            PageSecurityHeaders.ContentSecurityPolicyForBuild(styleNonce)
        );

        // Where React Aria looks for the nonce, for the `style` elements it adds.
        return TypedResults.Content(
            document.Replace(
                HeadTag,
                $"""{HeadTag}<meta property="csp-nonce" content="{styleNonce}">""",
                StringComparison.Ordinal
            ),
            "text/html; charset=utf-8"
        );
    }

    private static void SetCacheControl(StaticFileResponseContext file)
    {
        if (file.Context.Request.Path.StartsWithSegments(HashedAssetsPath))
        {
            file.Context.Response.Headers[HeaderNames.CacheControl] = HashedAssetCacheControl;
        }
    }

    // Read once, since an image's files don't change, and at startup, so that an image
    // without the build fails its first check, rather than serving a 500 to everyone.
    private static string ReadDocument(IWebHostEnvironment environment)
    {
        var file = environment.WebRootFileProvider.GetFileInfo(DocumentName);
        if (!file.Exists)
        {
            throw new InvalidOperationException(
                $"The web root has no {DocumentName}, so the SPA's production build is missing. Publish through the host's `package` Nx target, which builds it."
            );
        }

        using var reader = new StreamReader(file.CreateReadStream());
        var document = reader.ReadToEnd();
        if (!document.Contains(HeadTag, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"{DocumentName} has no {HeadTag} tag, for the Content Security Policy's nonce."
            );
        }

        return document;
    }
}
