using System.ComponentModel.DataAnnotations;
using Microsoft.Extensions.Configuration;

namespace B2cStarterRepo.ServiceDefaults;

/// <summary>
/// Settings that OpenTelemetry reads by its own standard names, from the
/// configuration's root. Only the ones a host can't do without are here.
/// </summary>
public sealed class TelemetryOptions
{
    /// <summary>
    /// The name that every log, trace, and metric is attributed to. Without
    /// it, OpenTelemetry names the host <c>unknown_service</c>, and its
    /// telemetry can't be told apart from another host's. Aspire sets it
    /// locally, and each deployed host's task definition sets it.
    /// </summary>
    [ConfigurationKeyName("OTEL_SERVICE_NAME")]
    [Required(ErrorMessage = "Set OTEL_SERVICE_NAME to name this host in its telemetry.")]
    public string ServiceName { get; set; } = "";
}
