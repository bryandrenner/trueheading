using System.ComponentModel.DataAnnotations;

namespace B2cStarter.SpaHosting;

/// <summary>
/// Where the Vite dev server is, in Development. The AppHost sets it, and so does the
/// host's launch profile, to the port that its SPA's Vite dev server
/// listens on when started alone.
/// </summary>
public sealed class ViteDevServerOptions
{
    public const string SectionName = "ViteDevServer";

    [Required(ErrorMessage = "Set ViteDevServer__Url to the Vite dev server's URL.")]
    [Url(ErrorMessage = "Set ViteDevServer__Url to an absolute URL.")]
    public string Url { get; set; } = "";
}
