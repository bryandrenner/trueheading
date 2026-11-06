using System.Net;

namespace B2cStarter.AppHost.Tests;

/// <summary>
/// Mailpit, which keeps every email the hosts send locally, as the AppHost runs it.
/// </summary>
public sealed class MailpitTests(AppHostFixture appHost) : IClassFixture<AppHostFixture>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Dashboard_LinksToTheInbox()
    {
        var mailpit = await appHost.WaitUntilHealthyAsync("mailpit", CancellationToken);

        var inbox = Assert.Single(
            mailpit.Urls,
            url => url.DisplayProperties.DisplayName == "Inbox"
        );
        Assert.Equal(Uri.UriSchemeHttp, new Uri(inbox.Url).Scheme);
    }

    [Fact]
    public async Task Api_ListsTheEmailItKeeps()
    {
        using var client = await appHost.CreateHttpClientAsync("mailpit", CancellationToken);

        using var response = await client.GetAsync("/api/v1/messages", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}
