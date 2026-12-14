using System.ComponentModel.DataAnnotations;
using Microsoft.Extensions.Configuration;

namespace B2cStarter.Database;

/// <summary>
/// Where the product's database is. The AppHost sets this locally, for each host that uses
/// it, and the host's task definition, such as the one in <c>apps/api/infra/service.tf</c>,
/// sets it when deployed.
/// </summary>
/// <remarks>
/// It may leave out the username and password, which Npgsql then reads from
/// <c>PGUSER</c> and <c>PGPASSWORD</c>, so that ECS can inject them from a secret,
/// without anything joining them into one string.
/// </remarks>
public sealed class ProductDatabaseOptions
{
    [ConfigurationKeyName("ConnectionStrings:database")]
    [Required(
        ErrorMessage = "Set ConnectionStrings__database to say which product database to use."
    )]
    public string ConnectionString { get; set; } = "";
}
