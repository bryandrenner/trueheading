using Aspire.Hosting.ApplicationModel;
using B2cStarter.AppHost.Tests;

[assembly: AssemblyFixture(typeof(AppHostFixture))]

namespace B2cStarter.AppHost.Tests;

/// <summary>
/// Starts the AppHost, and every host it runs, once for all the cross-host tests, and stops
/// them after the last. A test class takes it through its constructor, waits for the hosts
/// it calls, then calls them. The classes run in parallel against the one system, so a test
/// signs in as an email that no other uses, and asserts nothing that another may change.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(AppHostFixture appHost)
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
            await DistributedApplicationTestingBuilder.CreateAsync<Projects.B2cStarter_AppHost>(
                timeout.Token
            );
        KeepContainerDataToThemselves(builder);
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

    /// <summary>
    /// Waits until the resource reports healthy, then returns a client that calls its
    /// <c>http</c> endpoint as a browser would, keeping cookies, without following
    /// redirects, so that a test can read where it was sent.
    /// </summary>
    public async Task<HttpClient> CreateBrowserAsync(
        string resourceName,
        CancellationToken cancellationToken
    )
    {
        await App
            .ResourceNotifications.WaitForResourceHealthyAsync(resourceName, cancellationToken)
            .WaitAsync(StartTimeout, cancellationToken);

        return new HttpClient(new HttpClientHandler { AllowAutoRedirect = false })
        {
            BaseAddress = App.GetEndpoint(resourceName, "http"),
        };
    }

    /// <summary>The URL of one of a resource's endpoints, such as <c>https</c>.</summary>
    public Uri Endpoint(string resourceName, string endpointName) =>
        App.GetEndpoint(resourceName, endpointName);

    // So that a test starts from an empty database, and can run beside `mise
    // start`, whose PostgreSQL has the named volume to itself. Each container's
    // data goes when the container does.
    private static void KeepContainerDataToThemselves(IDistributedApplicationBuilder builder)
    {
        foreach (var container in builder.Resources.OfType<ContainerResource>())
        {
            foreach (var mount in container.Annotations.OfType<ContainerMountAnnotation>().ToList())
            {
                container.Annotations.Remove(mount);
            }
        }
    }

    /// <summary>
    /// Waits until the resource, which runs to completion, has finished, however
    /// that went, then returns its final state.
    /// </summary>
    public async Task<CustomResourceSnapshot> WaitUntilFinishedAsync(
        string resourceName,
        CancellationToken cancellationToken
    ) =>
        (
            await App
                .ResourceNotifications.WaitForResourceAsync(
                    resourceName,
                    resourceEvent =>
                        KnownResourceStates.TerminalStates.Contains(
                            resourceEvent.Snapshot.State?.Text
                        ),
                    cancellationToken
                )
                .WaitAsync(StartTimeout, cancellationToken)
        ).Snapshot;

    /// <summary>
    /// Waits until the resource reports healthy, then returns its state.
    /// </summary>
    public async Task<CustomResourceSnapshot> WaitUntilHealthyAsync(
        string resourceName,
        CancellationToken cancellationToken
    ) =>
        (
            await App
                .ResourceNotifications.WaitForResourceHealthyAsync(resourceName, cancellationToken)
                .WaitAsync(StartTimeout, cancellationToken)
        ).Snapshot;

    public async ValueTask DisposeAsync()
    {
        if (_app is not null)
        {
            await _app.DisposeAsync();
        }
    }
}
