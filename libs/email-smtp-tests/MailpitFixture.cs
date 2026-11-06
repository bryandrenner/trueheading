using System.Net.Http.Json;
using System.Text.Json.Serialization;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;

namespace B2cStarter.Email.Smtp.Tests;

/// <summary>
/// Runs Mailpit in a container, once for a test class: an SMTP server that keeps what
/// it's sent, and an HTTP API to read it back.
/// </summary>
/// <example>
/// <code>
/// public sealed class MyTests(MailpitFixture mailpit) : IClassFixture&lt;MailpitFixture&gt;
/// {
///     [Fact]
///     public async Task MyTest()
///     {
///         // Send to `mailpit.SmtpHost`:`mailpit.SmtpPort`, then:
///         var email = await mailpit.ReadLatestToAsync("someone@example.test", CancellationToken);
///     }
/// }
/// </code>
/// </example>
public sealed class MailpitFixture : IAsyncLifetime
{
    // Pinned by tag and digest, as the AppHost's is, so update them together.
    private const string MailpitImage =
        "docker.io/axllent/mailpit:v1.33.0@sha256:9b3a463be15354c0f0eba91697d80e3e0d8a5623ef0e627cacc836bc17fd5231";

    private const int SmtpContainerPort = 1025;
    private const int HttpContainerPort = 8025;

    private readonly IContainer _mailpit = new ContainerBuilder(MailpitImage)
        .WithPortBinding(SmtpContainerPort, assignRandomHostPort: true)
        .WithPortBinding(HttpContainerPort, assignRandomHostPort: true)
        .WithWaitStrategy(
            Wait.ForUnixContainer()
                .UntilHttpRequestIsSucceeded(request =>
                    request.ForPort(HttpContainerPort).ForPath("/readyz")
                )
        )
        .Build();

    private HttpClient? _api;

    private HttpClient Api =>
        _api ?? throw new InvalidOperationException("Mailpit hasn't started.");

    public string SmtpHost => _mailpit.Hostname;

    public int SmtpPort => _mailpit.GetMappedPublicPort(SmtpContainerPort);

    public async ValueTask InitializeAsync()
    {
        await _mailpit.StartAsync(TestContext.Current.CancellationToken);
        _api = new HttpClient
        {
            BaseAddress = new UriBuilder(
                Uri.UriSchemeHttp,
                _mailpit.Hostname,
                _mailpit.GetMappedPublicPort(HttpContainerPort)
            ).Uri,
        };
    }

    /// <summary>
    /// The latest email that Mailpit has received for <paramref name="address"/>, through
    /// its API's search and message endpoints.
    /// </summary>
    /// <remarks>See Mailpit's <see href="https://mailpit.axllent.org/docs/api-v1/">API docs</see>.</remarks>
    public async Task<MailpitMessage> ReadLatestToAsync(
        string address,
        CancellationToken cancellationToken
    )
    {
        var found = await Api.GetFromJsonAsync<MailpitSearch>(
            $"/api/v1/search?query={Uri.EscapeDataString($"to:\"{address}\"")}",
            cancellationToken
        );
        // Newest first.
        if (found?.Messages is not [var latest, ..])
        {
            throw new InvalidOperationException($"Mailpit has no email to {address}.");
        }

        return await Api.GetFromJsonAsync<MailpitMessage>(
                $"/api/v1/message/{latest.Id}",
                cancellationToken
            ) ?? throw new InvalidOperationException($"Mailpit has no message {latest.Id}.");
    }

    public async ValueTask DisposeAsync()
    {
        _api?.Dispose();
        await _mailpit.DisposeAsync();
    }

    private sealed record MailpitSearch(
        [property: JsonPropertyName("messages")] IReadOnlyList<MailpitSummary> Messages
    );

    private sealed record MailpitSummary([property: JsonPropertyName("ID")] string Id);
}

/// <summary>An email as Mailpit's API returns it, with only what the tests read.</summary>
public sealed record MailpitMessage(
    [property: JsonPropertyName("From")] MailpitAddress From,
    [property: JsonPropertyName("To")] IReadOnlyList<MailpitAddress> To,
    [property: JsonPropertyName("Subject")] string Subject,
    [property: JsonPropertyName("Text")] string Text,
    [property: JsonPropertyName("HTML")] string Html
);

public sealed record MailpitAddress(
    [property: JsonPropertyName("Name")] string Name,
    [property: JsonPropertyName("Address")] string Address
);
