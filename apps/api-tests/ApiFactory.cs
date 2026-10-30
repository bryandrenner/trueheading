using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace B2cStarterRepo.Api.Tests;

/// <summary>
/// Hosts the API in memory, with the settings that Aspire would give it. A
/// test that needs other settings or services derives a factory from it with
/// <c>WithWebHostBuilder</c>.
/// </summary>
public sealed class ApiFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder.UseSetting("OTEL_SERVICE_NAME", "api-tests");
}
