using System.ComponentModel.DataAnnotations;
using Microsoft.Extensions.Configuration;

namespace B2cStarter.IdentityStore;

/// <summary>
/// Where the identity host's database is. The AppHost sets this locally, for each host that
/// uses it, and the host's task definition, such as the one in
/// <c>apps/db-migrator/infra/task.tf</c>, sets it when deployed.
/// </summary>
/// <remarks>
/// It may leave out the username and password, which Npgsql then reads from
/// <c>PGUSER</c> and <c>PGPASSWORD</c>, so that a deployment can inject them from a
/// secret, without anything joining them into one string.
/// </remarks>
public sealed class IdentityStoreDatabaseOptions
{
    [ConfigurationKeyName("ConnectionStrings:identityDatabase")]
    [Required(
        ErrorMessage = "Set ConnectionStrings__identityDatabase to say which identity database to use."
    )]
    public string ConnectionString { get; set; } = "";
}
