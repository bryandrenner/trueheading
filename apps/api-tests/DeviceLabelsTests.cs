using B2cStarter.Api.BusinessItems;

namespace B2cStarter.Api.Tests;

/// <summary>The coarse label of the device that wrote something, from its user agent.</summary>
public sealed class DeviceLabelsTests
{
    [Theory]
    [InlineData(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
        "iPhone · Safari"
    )]
    [InlineData(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1",
        "iPhone · Chrome"
    )]
    [InlineData(
        "Mozilla/5.0 (iPad; CPU OS 17_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/140.0 Mobile/15E148 Safari/605.1.15",
        "iPad · Firefox"
    )]
    [InlineData(
        "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36",
        "Android · Chrome"
    )]
    [InlineData(
        "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36",
        "Android · Samsung Internet"
    )]
    [InlineData(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
        "Mac · Safari"
    )]
    [InlineData(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.0.0",
        "Windows · Edge"
    )]
    [InlineData(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 OPR/120.0.0.0",
        "Windows · Opera"
    )]
    [InlineData(
        "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
        "Linux · Firefox"
    )]
    [InlineData(
        "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
        "ChromeOS · Chrome"
    )]
    public void FromUserAgent_NamesTheDeviceAndTheBrowser(string userAgent, string label)
    {
        Assert.Equal(label, DeviceLabels.FromUserAgent(userAgent));
    }

    [Fact]
    public void FromUserAgent_WithOnlyOneKnown_NamesIt()
    {
        Assert.Equal("Windows", DeviceLabels.FromUserAgent("SomeApp/1.0 (Windows NT 10.0)"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("curl/8.14.1")]
    public void FromUserAgent_WhenNeitherIsKnown_IsNone(string? userAgent)
    {
        Assert.Null(DeviceLabels.FromUserAgent(userAgent));
    }
}
