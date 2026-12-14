using System.Net.Sockets;
using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MimeKit;

namespace B2cStarter.Email;

/// <summary>
/// Sends email over SMTP, with MailKit, opening a connection for each email.
/// </summary>
/// <remarks>
/// A connection per email is enough while email is sent from the request that triggers
/// it. The worker, which takes sending over, can keep one open across a batch.
/// </remarks>
internal sealed partial class SmtpEmailSender(
    EmailRenderer renderer,
    IOptions<EmailOptions> options,
    TimeProvider timeProvider,
    ILogger<SmtpEmailSender> logger
) : IEmailSender
{
    public async Task<EmailSendResult> SendAsync<TTemplate, TModel>(
        string recipientAddress,
        TModel model,
        CancellationToken cancellationToken
    )
        where TTemplate : EmailTemplate<TModel>
        where TModel : notnull
    {
        if (!MailboxAddress.TryParse(recipientAddress, out var recipient))
        {
            throw new ArgumentException(
                "Send email only to an email address.",
                nameof(recipientAddress)
            );
        }

        var settings = options.Value;
        var template = typeof(TTemplate).Name;
        var email = await renderer.RenderAsync<TTemplate, TModel>(model);
        using var message = Message(settings, recipient, email);

        // A timer from the injected clock, rather than MailKit's own timeout alone, so that
        // tests can make a server time out without waiting.
        using var timeout = new CancellationTokenSource(settings.Timeout, timeProvider);
        using var timeoutOrCanceled = CancellationTokenSource.CreateLinkedTokenSource(
            cancellationToken,
            timeout.Token
        );
        using var client = new SmtpClient { Timeout = (int)settings.Timeout.TotalMilliseconds };
        try
        {
            await client.ConnectAsync(
                settings.SmtpHost,
                settings.SmtpPort,
                SocketOptions(settings.SmtpSecurity),
                timeoutOrCanceled.Token
            );
            await client.SendAsync(message, timeoutOrCanceled.Token);
            await client.DisconnectAsync(quit: true, timeoutOrCanceled.Token);
        }
        catch (OperationCanceledException)
            when (timeout.IsCancellationRequested && !cancellationToken.IsCancellationRequested)
        {
            LogTimedOut(logger, template, settings.Timeout);
            return new EmailSendResult.NotSent();
        }
        catch (TimeoutException exception)
        {
            LogTimedOut(logger, template, settings.Timeout, exception);
            return new EmailSendResult.NotSent();
        }
        catch (Exception exception) when (IsRefusal(exception))
        {
            LogRefused(logger, template, settings.SmtpHost, settings.SmtpPort, exception);
            return new EmailSendResult.NotSent();
        }

        LogSent(logger, template, message.MessageId);
        return new EmailSendResult.Sent();
    }

    private static MimeMessage Message(
        EmailOptions settings,
        MailboxAddress recipient,
        RenderedEmail email
    )
    {
        var message = new MimeMessage { Subject = email.Subject };
        message.From.Add(new MailboxAddress(settings.SenderName, settings.SenderAddress));
        message.To.Add(recipient);

        // Plain text, then HTML, as multipart/alternative, so that a client shows the
        // last part it can.
        message.Body = new BodyBuilder
        {
            TextBody = email.PlainText,
            HtmlBody = email.Html,
        }.ToMessageBody();

        return message;
    }

    private static SecureSocketOptions SocketOptions(SmtpSecurity security) =>
        security switch
        {
            SmtpSecurity.StartTls => SecureSocketOptions.StartTls,
            SmtpSecurity.Tls => SecureSocketOptions.SslOnConnect,
            SmtpSecurity.None => SecureSocketOptions.None,
            _ => throw new ArgumentOutOfRangeException(nameof(security), security, null),
        };

    // What a server that's down, unreachable, or unwilling throws: a refused or dropped
    // connection, a reply that isn't success, or a failed TLS handshake. Anything else,
    // such as a template that fails to render, is a bug, so it isn't caught.
    private static bool IsRefusal(Exception exception) =>
        exception
            is SocketException
                or IOException
                or CommandException
                or ProtocolException
                or SslHandshakeException;

    [LoggerMessage(
        EventId = 6001,
        Level = LogLevel.Information,
        Message = "Sent the {Template} email, as {MessageId}."
    )]
    private static partial void LogSent(ILogger logger, string template, string? messageId);

    [LoggerMessage(
        EventId = 6002,
        Level = LogLevel.Warning,
        Message = "Didn't send the {Template} email, since the SMTP server at {SmtpHost}:{SmtpPort} refused it, or couldn't be reached."
    )]
    private static partial void LogRefused(
        ILogger logger,
        string template,
        string smtpHost,
        int smtpPort,
        Exception exception
    );

    [LoggerMessage(
        EventId = 6003,
        Level = LogLevel.Warning,
        Message = "Didn't send the {Template} email, since the SMTP server didn't accept it within {Timeout}."
    )]
    private static partial void LogTimedOut(
        ILogger logger,
        string template,
        TimeSpan timeout,
        Exception? exception = null
    );
}
