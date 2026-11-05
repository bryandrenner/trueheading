using System.ComponentModel.DataAnnotations;

namespace B2cStarter.Identity;

/// <summary>
/// Which database the identity host uses. The AppHost sets this locally.
/// </summary>
/// <remarks>
/// It may leave out the username and password, which Npgsql then reads from
/// <c>PGUSER</c> and <c>PGPASSWORD</c>, so that a deployment can inject them from a
/// secret, without anything joining them into one string.
/// </remarks>
public sealed class IdentityDatabaseOptions
{
    [ConfigurationKeyName("ConnectionStrings:identityDatabase")]
    [Required(
        ErrorMessage = "Set ConnectionStrings__identityDatabase to say which database to use."
    )]
    public string ConnectionString { get; set; } = "";
}
