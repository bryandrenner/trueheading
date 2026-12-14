using B2cStarter.ImageTesting;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;

namespace B2cStarter.WebClient.Image.Tests;

/// <summary>
/// Runs the web client's image once for a test class, as <c>nx package web-client</c>
/// built it for <c>HEAD</c>, with its port published on loopback, and removes it after
/// its last test.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(WebClientContainerFixture webClient) : IClassFixture&lt;WebClientContainerFixture&gt;
/// {
///     [Fact]
///     public async Task MyTest()
///     {
///         using var client = webClient.CreateHttpClient();
///         // ...
///     }
/// }
/// </code>
/// </example>
public sealed class WebClientContainerFixture : IAsyncLifetime
{
    // ASP.NET Core's port in Microsoft's images, which set it through
    // `ASPNETCORE_HTTP_PORTS`.
    private const int ContainerPort = 8080;

    private static readonly TimeSpan StartTimeout = TimeSpan.FromMinutes(1);

    private readonly IContainer _webClient = DeployableImage
        .NewContainer("web-client")
        .WithPortBinding(ContainerPort, assignRandomHostPort: true)
        .WithCreateParameterModifier(DeployableImage.PublishOnLoopback)
        .WithEnvironment("OTEL_SERVICE_NAME", "web-client")
        // Required, though nothing listens there. How the BFF forwards to the API is
        // covered by the component tests.
        .WithEnvironment("Api__Url", "http://127.0.0.1:9")
        // Required too, though nothing answers there. The BFF reads the identity host's
        // discovery only once someone signs in, which the component tests cover.
        .WithEnvironment("Oidc__Authority", "https://auth.example.test")
        .WithEnvironment("Oidc__ClientId", "web-client")
        .WithEnvironment("Oidc__ClientSecret", "a-stand-in-secret")
        .WithWaitStrategy(
            Wait.ForUnixContainer()
                .UntilHttpRequestIsSucceeded(request =>
                    request.ForPort(ContainerPort).ForPath("/alive")
                )
        )
        .Build();

    public async ValueTask InitializeAsync() =>
        await _webClient.StartOrExplainAsync(StartTimeout, TestContext.Current.CancellationToken);

    /// <summary>A client that calls the container's published port.</summary>
    public HttpClient CreateHttpClient() =>
        new()
        {
            BaseAddress = new UriBuilder(
                Uri.UriSchemeHttp,
                _webClient.Hostname,
                _webClient.GetMappedPublicPort(ContainerPort)
            ).Uri,
        };

    /// <summary>The user, by name or UID, of each process in the container.</summary>
    public Task<IReadOnlyList<string>> ProcessUsersAsync(CancellationToken cancellationToken) =>
        _webClient.ProcessUsersAsync(cancellationToken);

    public ValueTask DisposeAsync() => _webClient.DisposeAsync();
}
