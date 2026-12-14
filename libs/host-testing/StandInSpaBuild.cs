namespace B2cStarter.HostTesting;

/// <summary>
/// A small stand-in for a SPA's production build, in a folder that lasts until it's
/// disposed, for a test to give a host as its web root, so that it needn't build the SPA.
/// </summary>
public sealed class StandInSpaBuild : IDisposable
{
    /// <summary>The title of its page, to tell that a response is the page.</summary>
    public const string Title = "Stand-in";

    public const string HashedAssetPath = "/assets/index-abc123.js";

    public StandInSpaBuild()
    {
        Write(
            "index.html",
            $"<!doctype html><html lang=\"en\"><head><title>{Title}</title></head><body></body></html>"
        );
        Write(HashedAssetPath.TrimStart('/'), "console.log('stand-in')");
        Write("favicon.svg", "<svg></svg>");
    }

    /// <summary>The folder's path, for <c>UseWebRoot</c>.</summary>
    public string WebRoot { get; } = Directory.CreateTempSubdirectory("spa-build-").FullName;

    public void Dispose()
    {
        if (Directory.Exists(WebRoot))
        {
            Directory.Delete(WebRoot, recursive: true);
        }
    }

    private void Write(string path, string content)
    {
        var file = new FileInfo(Path.Combine(WebRoot, path));
        file.Directory!.Create();
        File.WriteAllText(file.FullName, content);
    }
}
