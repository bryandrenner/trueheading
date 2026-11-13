using MimeKit;

namespace B2cStarter.Email;

/// <summary>
/// Which addresses <see cref="IEmailSender"/> can send to, so that a caller can refuse
/// one where it's entered, rather than have <c>SendAsync</c> throw.
/// </summary>
public static class EmailRecipients
{
    // MimeKit's defaults, except that an address needs a domain, which MimeKit otherwise
    // lets a local mailbox leave out.
    private static readonly ParserOptions Strict = CreateStrict();

    /// <summary>
    /// Whether <paramref name="address"/> is one address alone, as MimeKit, which sends
    /// it, reads it, with no display name, comment, or anything it would drop.
    /// </summary>
    /// <example>
    /// <code>
    /// EmailRecipients.CanSendTo("ada@example.com"); // true
    /// EmailRecipients.CanSendTo("ada.@example.com"); // false
    /// EmailRecipients.CanSendTo("Ada &lt;ada@example.com&gt;"); // false
    /// </code>
    /// </example>
    public static bool CanSendTo(string address) =>
        MailboxAddress.TryParse(Strict, address, out var mailbox) && mailbox.Address == address;

    private static ParserOptions CreateStrict()
    {
        var options = ParserOptions.Default.Clone();
        options.AllowAddressesWithoutDomain = false;
        return options;
    }
}
