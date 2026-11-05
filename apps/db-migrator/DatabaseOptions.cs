using System.ComponentModel.DataAnnotations;

namespace B2cStarter.DbMigrator;

/// <summary>
/// Which database to migrate. Aspire sets this for a reference to the
/// <c>database</c> resource, and the task definition in
/// <c>apps/db-migrator/infra/task.tf</c> sets it when deployed.
/// </summary>
/// <remarks>
/// It may leave out the username and password, which Npgsql then reads from
/// <c>PGUSER</c> and <c>PGPASSWORD</c>, so that ECS can inject them from a secret,
/// without anything joining them into one string.
/// </remarks>
public sealed class DatabaseOptions
{
    [ConfigurationKeyName("ConnectionStrings:database")]
    [Required(ErrorMessage = "Set ConnectionStrings__database to say which database to migrate.")]
    public string ConnectionString { get; set; } = "";
}
