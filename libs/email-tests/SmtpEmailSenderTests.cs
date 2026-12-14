using B2cStarter.Email.Tests.Templates;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Testing;
using Microsoft.Extensions.Time.Testing;

namespace B2cStarter.Email.Tests;

/// <summary>
/// What a caller gets when the SMTP server won't take an email. Sending one that the
/// server accepts is shown against Mailpit, in <c>libs/email-smtp-tests</c>.
/// </summary>
public sealed class SmtpEmailSenderTests
{
    private const string Recipient = "someone@example.test";

    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(10);

    private static readonly ExampleEmail.Content Content = new(
        "Ada",
        new Uri("https://app.example.test/continue")
    );

    private readonly FakeTimeProvider _time = new();

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Send_NothingListening_IsNotSent_WithAProblemToShow()
    {
        var (sender, logs) = SenderFor(MisbehavingSmtpServer.ClosedPort());

        var result = await SendAsync(sender);

        AssertNotSent(result);
        Assert.Equal(6002, logs.LatestRecord.Id.Id);
        Assert.Equal(LogLevel.Warning, logs.LatestRecord.Level);
    }

    [Fact]
    public async Task Send_ServerRefusesService_IsNotSent_WithAProblemToShow()
    {
        await using var server = MisbehavingSmtpServer.Start();
        var (sender, logs) = SenderFor(server.Port);

        var sending = SendAsync(sender);
        await server.AcceptAsync("554 5.3.2 No service here", CancellationToken);
        var result = await sending;

        AssertNotSent(result);
        Assert.Equal(6002, logs.LatestRecord.Id.Id);
        Assert.NotNull(logs.LatestRecord.Exception);
    }

    [Fact]
    public async Task Send_ServerSaysNothing_TimesOut_WithAProblemToShow()
    {
        await using var server = MisbehavingSmtpServer.Start();
        var (sender, logs) = SenderFor(server.Port);

        var sending = SendAsync(sender);
        await server.AcceptAsync(greeting: null, CancellationToken);
        _time.Advance(Timeout);
        var result = await sending;

        AssertNotSent(result);
        Assert.Equal(6003, logs.LatestRecord.Id.Id);
        Assert.Equal(LogLevel.Warning, logs.LatestRecord.Level);
    }

    [Fact]
    public async Task Send_CallerCancels_IsCanceled_RatherThanTimedOut()
    {
        await using var server = MisbehavingSmtpServer.Start();
        var (sender, logs) = SenderFor(server.Port);
        using var caller = new CancellationTokenSource();

        var sending = sender.SendAsync<ExampleEmail, ExampleEmail.Content>(
            Recipient,
            Content,
            caller.Token
        );
        await server.AcceptAsync(greeting: null, CancellationToken);
        await caller.CancelAsync();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => sending);
        Assert.DoesNotContain(logs.GetSnapshot(), record => record.Level >= LogLevel.Warning);
    }

    [Theory]
    [InlineData("")]
    [InlineData("not an address")]
    public async Task Send_ToSomethingThatIsNotAnAddress_Fails(string to)
    {
        var (sender, _) = SenderFor(MisbehavingSmtpServer.ClosedPort());

        await Assert.ThrowsAsync<ArgumentException>(() =>
            sender.SendAsync<ExampleEmail, ExampleEmail.Content>(to, Content, CancellationToken)
        );
    }

    private static Task<EmailSendResult> SendAsync(IEmailSender sender) =>
        sender.SendAsync<ExampleEmail, ExampleEmail.Content>(Recipient, Content, CancellationToken);

    private static void AssertNotSent(EmailSendResult result)
    {
        var notSent = Assert.IsType<EmailSendResult.NotSent>(result);
        Assert.Equal(StatusCodes.Status503ServiceUnavailable, notSent.Problem.Status);
        Assert.Equal(EmailSendResult.NotSentCode, notSent.Problem.Extensions["code"]);
    }

    private (IEmailSender Sender, FakeLogCollector Logs) SenderFor(int port)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["SmtpHost"] = "127.0.0.1",
                    ["SmtpPort"] = port.ToString(System.Globalization.CultureInfo.InvariantCulture),
                    ["SmtpSecurity"] = nameof(SmtpSecurity.None),
                    ["SenderAddress"] = "hello@example.test",
                    ["SenderName"] = "B2C Starter",
                    ["Timeout"] = Timeout.ToString(),
                }
            )
            .Build();
        var services = new ServiceCollection()
            .AddLogging(logging => logging.AddFakeLogging())
            .AddSingleton<TimeProvider>(_time)
            .AddEmail(configuration)
            .BuildServiceProvider();

        return (services.GetRequiredService<IEmailSender>(), services.GetFakeLogCollector());
    }
}
