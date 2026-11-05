using System.ComponentModel.DataAnnotations;

namespace B2cStarter.WebClient;

/// <summary>
/// Where the Vite dev server is, in Development. The AppHost sets it, and so does the
/// BFF's launch profile, to Vite's default port.
/// </summary>
public sealed class ViteDevServerOptions
{
    [Required(ErrorMessage = "Set ViteDevServer__Url to the Vite dev server's URL.")]
    [Url(ErrorMessage = "Set ViteDevServer__Url to an absolute URL.")]
    public string Url { get; set; } = "";
}
