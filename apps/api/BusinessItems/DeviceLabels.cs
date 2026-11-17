namespace B2cStarter.Api.BusinessItems;

/// <summary>
/// A coarse label of the device that wrote something, such as "iPhone · Safari", from
/// its request's <c>User-Agent</c>, so that a user can tell their own devices apart when
/// two of their saves conflict. It names only the kind of device and the browser, which
/// many people share, so it identifies no one.
/// </summary>
public static class DeviceLabels
{
    private const string Separator = " · ";

    // In the order they're tested, since each later one's token also appears in some
    // earlier one's user agent: an Android phone says "Linux", and Edge says "Chrome".
    private static readonly (string Token, string Name)[] Devices =
    [
        ("iPhone", "iPhone"),
        ("iPad", "iPad"),
        ("Android", "Android"),
        ("CrOS", "ChromeOS"),
        ("Windows", "Windows"),
        ("Macintosh", "Mac"),
        ("Linux", "Linux"),
    ];

    private static readonly (string Token, string Name)[] Browsers =
    [
        ("Edg", "Edge"),
        ("OPR/", "Opera"),
        ("SamsungBrowser/", "Samsung Internet"),
        ("Firefox/", "Firefox"),
        ("FxiOS/", "Firefox"),
        ("CriOS/", "Chrome"),
        ("Chrome/", "Chrome"),
        ("Safari/", "Safari"),
    ];

    /// <summary>
    /// The device and the browser, either alone when only it can be told, or none, when
    /// neither can, such as for a script.
    /// </summary>
    public static string? FromUserAgent(string? userAgent)
    {
        if (string.IsNullOrWhiteSpace(userAgent))
        {
            return null;
        }

        var device = Find(Devices, userAgent);
        var browser = Find(Browsers, userAgent);
        return (device, browser) switch
        {
            (null, null) => null,
            (_, null) => device,
            (null, _) => browser,
            _ => device + Separator + browser,
        };
    }

    private static string? Find((string Token, string Name)[] candidates, string userAgent)
    {
        foreach (var (token, name) in candidates)
        {
            if (userAgent.Contains(token, StringComparison.Ordinal))
            {
                return name;
            }
        }

        return null;
    }
}
