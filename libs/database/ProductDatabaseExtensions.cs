using B2cStarter.ServiceDefaults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;

namespace B2cStarter.Database;

public static class ProductDatabaseExtensions
{
    /// <summary>
    /// Registers <see cref="ProductDbContext"/>, on the database that
    /// <see cref="ProductDatabaseOptions"/> names, and its health check.
    /// </summary>
    /// <remarks>
    /// The context isn't pooled, as Aspire's <c>AddNpgsqlDbContext</c> would have it, since
    /// it holds a request's team, <see cref="ProductDbContext.ActingTeamId"/>, which a
    /// pooled one would keep for the next request. Nor does it retry, since a host that
    /// opens a transaction of its own can't have EF Core retry within it.
    /// </remarks>
    /// <example>
    /// <code>
    /// builder.AddServiceDefaults();
    /// builder.AddProductDatabase();
    /// </code>
    /// </example>
    public static TBuilder AddProductDatabase<TBuilder>(this TBuilder builder)
        where TBuilder : IHostApplicationBuilder
    {
        builder.Services.AddValidatedOptions<ProductDatabaseOptions>(builder.Configuration);
        builder.Services.AddDbContext<ProductDbContext>(
            (services, options) =>
                options.UseNpgsql(
                    services
                        .GetRequiredService<IOptions<ProductDatabaseOptions>>()
                        .Value.ConnectionString
                )
        );

        // Untagged, so `/health` runs it, and `/alive` doesn't, so that an outage of the
        // database doesn't get a healthy process restarted.
        builder.Services.AddHealthChecks().AddDbContextCheck<ProductDbContext>("database");

        return builder;
    }
}
