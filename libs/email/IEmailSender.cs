namespace B2cStarter.Email;

/// <summary>
/// Renders an email from its template, and sends it.
/// </summary>
/// <example>
/// <code>
/// var result = await emailSender.SendAsync&lt;SignInEmail, SignInEmail.Content&gt;(
///     "someone@example.com",
///     new SignInEmail.Content(link, code),
///     cancellationToken
/// );
/// if (result is EmailSendResult.NotSent notSent)
/// {
///     return TypedResults.Problem(notSent.Problem);
/// }
/// </code>
/// </example>
public interface IEmailSender
{
    /// <summary>
    /// Sends the email that <typeparamref name="TTemplate"/> renders from
    /// <paramref name="model"/>, to <paramref name="recipientAddress"/>.
    /// </summary>
    /// <returns>
    /// Whether the SMTP server accepted it. It wasn't sent if the server refused it, or
    /// didn't answer in time, and nothing tries again.
    /// </returns>
    /// <exception cref="ArgumentException"><paramref name="recipientAddress"/> isn't an email address.</exception>
    /// <exception cref="OperationCanceledException"><paramref name="cancellationToken"/> was canceled.</exception>
    Task<EmailSendResult> SendAsync<TTemplate, TModel>(
        string recipientAddress,
        TModel model,
        CancellationToken cancellationToken
    )
        where TTemplate : EmailTemplate<TModel>
        where TModel : notnull;
}
