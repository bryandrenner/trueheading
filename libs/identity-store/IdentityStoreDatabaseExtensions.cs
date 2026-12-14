using B2cStarter.ServiceDefaults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace B2cStarter.IdentityStore;

public static class IdentityStoreDatabaseExtensions
{
    /// <summary>
    /// Registers <see cref="IdentityStoreDbContext"/>, on the database that
    /// <see cref="IdentityStoreDatabaseOptions"/> names, and its health check, as
    /// <c>AddProductDatabase</c> does the product's.
    /// </summary>
    /// <example>
    /// <code>
    /// builder.AddServiceDefaults();
    /// builder.AddIdentityStoreDatabase();
    /// </code>
    /// </example>
    public static TBuilder AddIdentityStoreDatabase<TBuilder>(this TBuilder builder)
        where TBuilder : IHostApplicationBuilder
    {
        builder.Services.AddValidatedOptions<IdentityStoreDatabaseOptions>(builder.Configuration);
        builder.Services.AddDbContext<IdentityStoreDbContext>(
            (services, options) =>
                options.UseNpgsql(
                    services
                        .GetRequiredService<IOptions<IdentityStoreDatabaseOptions>>()
                        .Value.ConnectionString
                )
        );

        // Untagged, so `/health` runs it, and `/alive` doesn't, so that an outage of the
        // database doesn't get a healthy process restarted. A host that uses both
        // databases has both checks, so each has a name of its own.
        builder
            .Services.AddHealthChecks()
            .AddDbContextCheck<IdentityStoreDbContext>("identity-database");

        return builder;
    }
}
