using B2cStarter.Email.Smtp.Tests.Templates;
using B2cStarter.ServiceDefaults;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace B2cStarter.Email.Smtp.Tests;

/// <summary>
/// Sending an email, as a host does, to Mailpit, and reading it back: a working example
/// to copy.
/// </summary>
public sealed class SendingTests(MailpitFixture mailpit) : IClassFixture<MailpitFixture>
{
    private const string Recipient = "ada@example.test";

    private static readonly WelcomeEmail.Content Content = new(
        "Ada",
        new Uri("https://app.example.test/start")
    );

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Send_DeliversTheEmail_FromTheSender_ToTheRecipient()
    {
        using var host = await StartHostAsync();

        var result = await SendAsync(host);

        Assert.IsType<EmailSendResult.Sent>(result);
        var email = await mailpit.ReadLatestToAsync(Recipient, CancellationToken);
        Assert.Equal(new MailpitAddress("B2C Starter", "hello@example.test"), email.From);
        Assert.Equal(Recipient, Assert.Single(email.To).Address);
        Assert.Equal("Welcome", email.Subject);
    }

    [Fact]
    public async Task Send_DeliversAnHtmlPart_AndAPlainTextPart()
    {
        using var host = await StartHostAsync();

        await SendAsync(host);

        var email = await mailpit.ReadLatestToAsync(Recipient, CancellationToken);
        Assert.Contains("<html lang=\"en\" dir=\"ltr\">", email.Html, StringComparison.Ordinal);
        Assert.Contains(
            "<a href=\"https://app.example.test/start\">Get started</a>",
            email.Html,
            StringComparison.Ordinal
        );
        Assert.Contains(
            "Get started: https://app.example.test/start",
            email.Text,
            StringComparison.Ordinal
        );
    }

    private static Task<EmailSendResult> SendAsync(IHost host) =>
        host
            .Services.GetRequiredService<IEmailSender>()
            .SendAsync<WelcomeEmail, WelcomeEmail.Content>(Recipient, Content, CancellationToken);

    // Set up as a host sets it up, with its settings from configuration, as the AppHost
    // gives them to a host, in `Email__…` variables.
    private async Task<IHost> StartHostAsync()
    {
        var builder = Host.CreateEmptyApplicationBuilder(new HostApplicationBuilderSettings());
        builder.Configuration.AddInMemoryCollection(
            new Dictionary<string, string?>
            {
                ["OTEL_SERVICE_NAME"] = "email-smtp-tests",
                ["Email:SmtpHost"] = mailpit.SmtpHost,
                ["Email:SmtpPort"] = mailpit.SmtpPort.ToString(
                    System.Globalization.CultureInfo.InvariantCulture
                ),
                ["Email:SmtpSecurity"] = nameof(SmtpSecurity.None),
                ["Email:SenderAddress"] = "hello@example.test",
                ["Email:SenderName"] = "B2C Starter",
            }
        );
        builder.AddServiceDefaults();
        builder.Services.AddEmail(builder.Configuration.GetSection(EmailOptions.SectionName));

        var host = builder.Build();
        await host.StartAsync(CancellationToken);

        return host;
    }
}
