using System.ComponentModel.DataAnnotations;

namespace B2cStarter.Api;

/// <summary>
/// Which database the API uses. The AppHost sets this locally, and the task
/// definition in <c>apps/api/infra/service.tf</c> sets it when deployed.
/// </summary>
/// <remarks>
/// It may leave out the username and password, which Npgsql then reads from
/// <c>PGUSER</c> and <c>PGPASSWORD</c>, so that ECS can inject them from a secret,
/// without anything joining them into one string.
/// </remarks>
public sealed class DatabaseOptions
{
    [ConfigurationKeyName("ConnectionStrings:database")]
    [Required(ErrorMessage = "Set ConnectionStrings__database to say which database to use.")]
    public string ConnectionString { get; set; } = "";
}
