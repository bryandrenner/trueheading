using B2cStarter.ImageTesting;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;

namespace B2cStarter.Identity.Image.Tests;

/// <summary>
/// Runs the identity host's image once for a test class, as <c>nx package identity</c>
/// built it for <c>HEAD</c>, outside Development, with throwaway signing and encryption
/// certificates, and its port published on loopback, and removes it after its last
/// test. That it starts at all shows that the image can normalize text, which it
/// refuses to start without. Nothing listens at its database's address, since what it does with the
/// database is covered by <c>apps/identity-database-tests</c>.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(IdentityContainerFixture identity) : IClassFixture&lt;IdentityContainerFixture&gt;
/// {
///     [Fact]
///     public async Task MyTest()
///     {
///         using var client = identity.CreateHttpClient();
///         // ...
///     }
/// }
/// </code>
/// </example>
public sealed class IdentityContainerFixture : IAsyncLifetime
{
    // ASP.NET Core's port in Microsoft's images, which set it through
    // `ASPNETCORE_HTTP_PORTS`.
    private const int ContainerPort = 8080;

    private static readonly TimeSpan StartTimeout = TimeSpan.FromMinutes(1);

    private readonly IContainer _identity = DeployableImage
        .NewContainer("identity")
        .WithPortBinding(ContainerPort, assignRandomHostPort: true)
        .WithCreateParameterModifier(DeployableImage.PublishOnLoopback)
        .WithEnvironment(RequiredSettings)
        .WithWaitStrategy(
            Wait.ForUnixContainer()
                .UntilHttpRequestIsSucceeded(request =>
                    request.ForPort(ContainerPort).ForPath("/alive")
                )
        )
        .Build();

    /// <summary>
    /// Every setting the image needs to start, so that a test can leave one out.
    /// </summary>
    public static IReadOnlyDictionary<string, string> RequiredSettings { get; } =
        new Dictionary<string, string>
        {
            ["OTEL_SERVICE_NAME"] = "identity",
            // Port 9 is discard, so nothing answers there.
            ["ConnectionStrings__identityDatabase"] =
                "Host=127.0.0.1;Port=9;Database=b2c_starter_identity",
            ["OidcCertificates__Signing"] = TestCertificates.NewBase64Pkcs12("signing"),
            ["OidcCertificates__Encryption"] = TestCertificates.NewBase64Pkcs12("encryption"),
            // Nothing answers at port 9 either. No test here sends email.
            ["Email__SmtpHost"] = "127.0.0.1",
            ["Email__SmtpPort"] = "9",
            ["Email__SenderAddress"] = "sign-in@example.test",
            ["Email__SenderName"] = "B2C Starter",
            ["SignIn__PublicUrl"] = "https://auth.example.test",
        };

    public async ValueTask InitializeAsync() =>
        await _identity.StartOrExplainAsync(StartTimeout, TestContext.Current.CancellationToken);

    /// <summary>A client that calls the container's published port.</summary>
    public HttpClient CreateHttpClient() =>
        new()
        {
            BaseAddress = new UriBuilder(
                Uri.UriSchemeHttp,
                _identity.Hostname,
                _identity.GetMappedPublicPort(ContainerPort)
            ).Uri,
        };

    /// <summary>The user, by name or UID, of each process in the container.</summary>
    public Task<IReadOnlyList<string>> ProcessUsersAsync(CancellationToken cancellationToken) =>
        _identity.ProcessUsersAsync(cancellationToken);

    /// <summary>
    /// Runs another container from the image with only the settings that are given, until
    /// it exits, and returns its exit code and output.
    /// </summary>
    /// <remarks>
    /// With an init process, as a deployment's task definition needs to give it, through
    /// <c>initProcessEnabled</c>. As PID 1, the host would never exit after an unhandled
    /// exception, since the kernel ignores the runtime's <c>SIGABRT</c> to PID 1 (see
    /// docs/engineering/debt.md).
    /// </remarks>
    public static Task<ImageRun> RunToExitAsync(
        IEnumerable<KeyValuePair<string, string>> settings,
        CancellationToken cancellationToken
    ) =>
        DeployableImage
            .NewContainer("identity")
            .WithEnvironment(new Dictionary<string, string>(settings))
            .WithCreateParameterModifier(parameters => parameters.HostConfig!.Init = true)
            .RunToExitAsync(StartTimeout, cancellationToken);

    public ValueTask DisposeAsync() => _identity.DisposeAsync();
}
