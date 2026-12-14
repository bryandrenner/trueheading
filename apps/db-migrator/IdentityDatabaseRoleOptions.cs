using System.ComponentModel.DataAnnotations;

namespace B2cStarter.DbMigrator;

/// <summary>
/// The role that the identity host connects as, which the DB migrator creates. The
/// AppHost sets these locally, and the task definition in
/// <c>apps/db-migrator/infra/task.tf</c> injects them from a secret when deployed.
/// </summary>
internal sealed class IdentityDatabaseRoleOptions
{
    public const string SectionName = "IdentityDatabaseRole";

    [Required(
        ErrorMessage = "Set IdentityDatabaseRole__Username to name the identity host's database role."
    )]
    public string Username { get; set; } = "";

    [Required(
        ErrorMessage = "Set IdentityDatabaseRole__Password to give the identity host's database role one."
    )]
    public string Password { get; set; } = "";
}
