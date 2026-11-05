using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace B2cStarter.Identity.Tests;

/// <summary>
/// Hosts the identity host in memory, in Development, with the settings that Aspire
/// would give it, except that nothing listens at its database's address, and it has no
/// clients to register, so that these tests start no container. A test that needs other
/// settings derives a factory from it with <c>WithWebHostBuilder</c>. A test that needs
/// a real database goes in <c>apps/identity-database-tests</c>.
/// </summary>
public sealed class IdentityFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder
            .UseSetting("OTEL_SERVICE_NAME", "identity-tests")
            // Port 1 refuses a connection at once, rather than timing out.
            .UseSetting(
                "ConnectionStrings:identityDatabase",
                "Host=127.0.0.1;Port=1;Database=b2c_starter_identity;Username=nobody"
            );
}
