using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace B2cStarter.Api.Tests;

/// <summary>
/// Hosts the API in memory, with the settings that Aspire would give it, except
/// that nothing listens at its database's address, so that these tests start no
/// container. A test that needs other settings or services derives a factory from it
/// with <c>WithWebHostBuilder</c>. A test that needs a real database goes in
/// <c>apps/api-database-tests</c>.
/// </summary>
public sealed class ApiFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder
            .UseSetting("OTEL_SERVICE_NAME", "api-tests")
            // Port 1 refuses a connection at once, rather than timing out.
            .UseSetting(
                "ConnectionStrings:database",
                "Host=127.0.0.1;Port=1;Database=b2c_starter;Username=nobody"
            );
}
