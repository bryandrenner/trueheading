using System.ComponentModel.DataAnnotations;

namespace B2cStarter.DbMigrator;

/// <summary>
/// Which databases to migrate: the product's, and the identity host's, on the same
/// server. Aspire sets these for references to the <c>database</c> and
/// <c>identity-database</c> resources, and the task definition in
/// <c>apps/db-migrator/infra/task.tf</c> sets them when deployed.
/// </summary>
/// <remarks>
/// They may leave out the username and password, which Npgsql then reads from
/// <c>PGUSER</c> and <c>PGPASSWORD</c>, so that ECS can inject them from a secret,
/// without anything joining them into one string. A database that doesn't exist yet
/// is created, so the user needs the right to create one, as RDS's master user has.
/// </remarks>
public sealed class DatabaseOptions
{
    [ConfigurationKeyName("ConnectionStrings:database")]
    [Required(
        ErrorMessage = "Set ConnectionStrings__database to say which product database to migrate."
    )]
    public string ConnectionString { get; set; } = "";

    [ConfigurationKeyName("ConnectionStrings:identityDatabase")]
    [Required(
        ErrorMessage = "Set ConnectionStrings__identityDatabase to say which identity database to migrate."
    )]
    public string IdentityConnectionString { get; set; } = "";
}
