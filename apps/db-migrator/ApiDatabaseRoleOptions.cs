using System.ComponentModel.DataAnnotations;

namespace B2cStarter.DbMigrator;

/// <summary>
/// The role that the API connects as, which the DB migrator creates. The AppHost sets
/// these locally, and the task definition in <c>apps/db-migrator/infra/task.tf</c>
/// injects them from a secret when deployed.
/// </summary>
internal sealed class ApiDatabaseRoleOptions
{
    public const string SectionName = "ApiDatabaseRole";

    [Required(ErrorMessage = "Set ApiDatabaseRole__Username to name the API's database role.")]
    public string Username { get; set; } = "";

    [Required(ErrorMessage = "Set ApiDatabaseRole__Password to give the API's database role one.")]
    public string Password { get; set; } = "";
}
