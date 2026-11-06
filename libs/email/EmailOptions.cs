using System.ComponentModel.DataAnnotations;

namespace B2cStarter.Email;

/// <summary>
/// The SMTP server that email goes through, and who it's from. Locally, the AppHost
/// points it at Mailpit.
/// </summary>
public sealed class EmailOptions
{
    public const string SectionName = "Email";

    [Required(ErrorMessage = "Set Email__SmtpHost to the SMTP server's host name.")]
    public string SmtpHost { get; set; } = "";

    [Range(1, 65535, ErrorMessage = "Set Email__SmtpPort to the SMTP server's port.")]
    public int SmtpPort { get; set; }

    /// <summary>
    /// How the connection is encrypted. It requires STARTTLS unless set otherwise, so that
    /// a server that doesn't offer it fails the send, rather than email going out in the
    /// clear. Mailpit, locally, takes <see cref="SmtpSecurity.None"/>.
    /// </summary>
    [EnumDataType(typeof(SmtpSecurity))]
    public SmtpSecurity SmtpSecurity { get; set; } = SmtpSecurity.StartTls;

    [Required(ErrorMessage = "Set Email__SenderAddress to the address that email is from.")]
    [EmailAddress(ErrorMessage = "Set Email__SenderAddress to an email address.")]
    public string SenderAddress { get; set; } = "";

    [Required(ErrorMessage = "Set Email__SenderName to the name that email is from.")]
    public string SenderName { get; set; } = "";

    /// <summary>
    /// How long a send may take, from connecting to the server to its accepting the email.
    /// Email is sent from the request that triggers it, so this bounds how long that
    /// request waits on a server that doesn't answer.
    /// </summary>
    [Range(
        typeof(TimeSpan),
        "00:00:01",
        "00:02:00",
        ErrorMessage = "Set Email__Timeout to between 1 second and 2 minutes, such as 00:00:10."
    )]
    public TimeSpan Timeout { get; set; } = TimeSpan.FromSeconds(10);
}

public enum SmtpSecurity
{
    /// <summary>Connects in the clear, then requires the server to upgrade it.</summary>
    StartTls,

    /// <summary>Connects with TLS from the start, as on port 465.</summary>
    Tls,

    /// <summary>Never encrypts. Only for a local server, such as Mailpit.</summary>
    None,
}
