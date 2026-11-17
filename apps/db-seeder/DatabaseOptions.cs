using System.ComponentModel.DataAnnotations;

namespace B2cStarter.DbSeeder;

/// <summary>
/// Which databases to seed: the product's, and the identity host's, on the same server.
/// Aspire sets these for references to the <c>database</c> and <c>identity-database</c>
/// resources, as the server's master user, to whom row-level security doesn't apply, so
/// that it can seed every team.
/// </summary>
public sealed class DatabaseOptions
{
    [ConfigurationKeyName("ConnectionStrings:database")]
    [Required(
        ErrorMessage = "Set ConnectionStrings__database to say which product database to seed."
    )]
    public string ConnectionString { get; set; } = "";

    [ConfigurationKeyName("ConnectionStrings:identityDatabase")]
    [Required(
        ErrorMessage = "Set ConnectionStrings__identityDatabase to say which identity database to seed."
    )]
    public string IdentityConnectionString { get; set; } = "";
}
