namespace B2cStarterRepo.AppHost.Tests;

/// <summary>
/// Starts the AppHost, and every host it runs, once for a test class, and
/// stops them after its last test. A cross-host test takes it through
/// <c>IClassFixture</c>, waits for the hosts it calls, then calls them.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(AppHostFixture appHost) : IClassFixture&lt;AppHostFixture&gt;
/// {
///     [Fact]
///     public async Task MyTest()
///     {
///         using var client = await appHost.CreateHttpClientAsync("api", CancellationToken);
///         // ...
///     }
/// }
/// </code>
/// </example>
public sealed class AppHostFixture : IAsyncLifetime
{
    // Long enough for a cold start of every host on a CI runner.
    private static readonly TimeSpan StartTimeout = TimeSpan.FromMinutes(3);

    private DistributedApplication? _app;

    private DistributedApplication App =>
        _app ?? throw new InvalidOperationException("The AppHost hasn't started.");

    public async ValueTask InitializeAsync()
    {
        using var timeout = new CancellationTokenSource(StartTimeout);
        var builder =
            await DistributedApplicationTestingBuilder.CreateAsync<Projects.B2cStarterRepo_AppHost>(
                timeout.Token
            );
        _app = await builder.BuildAsync(timeout.Token);
        await _app.StartAsync(timeout.Token);
    }

    /// <summary>
    /// Waits until the resource reports healthy, then returns a client that
    /// calls its <c>http</c> endpoint.
    /// </summary>
    /// <remarks>
    /// Not its <c>https</c> endpoint, since on Linux, such as on a CI runner,
    /// the HTTPS development certificate isn't trusted.
    /// </remarks>
    /// <param name="resourceName">Its name in the AppHost, such as <c>api</c>.</param>
    public async Task<HttpClient> CreateHttpClientAsync(
        string resourceName,
        CancellationToken cancellationToken
    )
    {
        await App
            .ResourceNotifications.WaitForResourceHealthyAsync(resourceName, cancellationToken)
            .WaitAsync(StartTimeout, cancellationToken);

        return App.CreateHttpClient(resourceName, "http");
    }

    public async ValueTask DisposeAsync()
    {
        if (_app is not null)
        {
            await _app.DisposeAsync();
        }
    }
}
