using System.Net;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace B2cStarter.WebClient.Tests;

/// <summary>
/// What the BFF serves outside Development: the SPA's production build, and its routes.
/// </summary>
public sealed partial class SpaBuildTests(SpaBuildFactory factory) : IClassFixture<SpaBuildFactory>
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Theory]
    [InlineData("/")]
    [InlineData("/index.html")]
    [InlineData("/items/new")]
    [InlineData("/items/a.canonical-id")]
    public async Task Route_GetsTheDocument(string path)
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(path, CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/html", response.Content.Headers.ContentType?.MediaType);
        Assert.Contains(
            "<title>Stand-in</title>",
            await response.Content.ReadAsStringAsync(CancellationToken)
        );
    }

    [Fact]
    public async Task Route_ThatChangesState_IsNotServedTheDocument()
    {
        using var client = factory.CreateClient();

        using var response = await client.PostAsync("/items/new", null, CancellationToken);

        Assert.Equal(HttpStatusCode.MethodNotAllowed, response.StatusCode);
    }

    [Fact]
    public async Task HealthEndpoints_AreNotRoutesOfTheSpa()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/alive", CancellationToken);

        Assert.Equal("Healthy", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    [Fact]
    public async Task Document_CarriesARestrictiveContentSecurityPolicy()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/", CancellationToken);

        var policy = Assert.Single(response.Headers.GetValues("Content-Security-Policy"));
        Assert.Contains("default-src 'none'", policy);
        Assert.Contains("script-src 'self';", policy);
        Assert.Contains("connect-src 'self';", policy);
        Assert.Contains("base-uri 'none'", policy);
        Assert.Contains("frame-ancestors 'none'", policy);
        Assert.DoesNotContain("unsafe-inline", policy);
        Assert.DoesNotContain("unsafe-eval", policy);
        Assert.DoesNotContain("data:", policy);
    }

    [Fact]
    public async Task Document_GivesReactAriaTheNonceThatThePolicyAllows()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/", CancellationToken);

        Assert.Equal(
            NonceInPolicy(response),
            NonceInDocument(await response.Content.ReadAsStringAsync(CancellationToken))
        );
    }

    [Fact]
    public async Task Document_HasANewNonceForEachResponse()
    {
        using var client = factory.CreateClient();

        using var first = await client.GetAsync("/", CancellationToken);
        using var second = await client.GetAsync("/", CancellationToken);

        Assert.NotEqual(NonceInPolicy(first), NonceInPolicy(second));
    }

    [Fact]
    public async Task Document_KeepsTheRestOfTheRestrictiveHeaders()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/", CancellationToken);

        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
        Assert.Equal("DENY", Assert.Single(response.Headers.GetValues("X-Frame-Options")));
        Assert.Equal(
            "nosniff",
            Assert.Single(response.Headers.GetValues("X-Content-Type-Options"))
        );
        Assert.Equal(
            "max-age=31536000; includeSubDomains",
            Assert.Single(response.Headers.GetValues("Strict-Transport-Security"))
        );
        Assert.Contains(
            "camera=()",
            Assert.Single(response.Headers.GetValues("Permissions-Policy"))
        );
    }

    [Fact]
    public async Task HashedAsset_IsCachedForever()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(
            SpaBuildFactory.HashedAssetPath,
            CancellationToken
        );

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(
            "public, max-age=31536000, immutable",
            response.Headers.CacheControl?.ToString()
        );
    }

    [Fact]
    public async Task OtherFile_IsServedAndNotCached()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/favicon.svg", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
    }

    // A page's script from an older build mustn't be answered with a page.
    [Fact]
    public async Task MissingHashedAsset_GetsANotFoundProblem()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/assets/index-old.js", CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public void WebRootWithoutTheBuild_StopsTheHost()
    {
        var emptyWebRoot = Directory.CreateTempSubdirectory("spa-build-");
        try
        {
            using var host = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
                builder
                    .UseEnvironment("Production")
                    .UseSetting("OTEL_SERVICE_NAME", "web-client-tests")
                    .UseSetting("Api:Url", SpaBuildFactory.UnreachableApiUrl)
                    .UseWebRoot(emptyWebRoot.FullName)
            );

            var exception = Assert.Throws<InvalidOperationException>(() => host.CreateClient());

            Assert.Contains("production build", exception.Message);
        }
        finally
        {
            emptyWebRoot.Delete();
        }
    }

    private static string NonceInPolicy(HttpResponseMessage response) =>
        PolicyNonce()
            .Match(Assert.Single(response.Headers.GetValues("Content-Security-Policy")))
            .Groups[1]
            .Value;

    private static string NonceInDocument(string document) =>
        DocumentNonce().Match(document).Groups[1].Value;

    [GeneratedRegex("style-src 'self' 'nonce-([^']+)'")]
    private static partial Regex PolicyNonce();

    [GeneratedRegex("""<meta property="csp-nonce" content="([^"]+)">""")]
    private static partial Regex DocumentNonce();
}
