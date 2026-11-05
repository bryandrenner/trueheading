using B2cStarter.Database;
using B2cStarter.DbMigrator;
using B2cStarter.IdentityStore;
using B2cStarter.ServiceDefaults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

var builder = Host.CreateApplicationBuilder(args);
builder.AddServiceDefaults();
builder.Services.AddValidatedOptions<DatabaseOptions>(builder.Configuration);
builder.Services.AddValidatedOptions<ApiDatabaseRoleOptions>(
    builder.Configuration.GetSection(ApiDatabaseRoleOptions.SectionName)
);
builder.Services.AddValidatedOptions<IdentityDatabaseRoleOptions>(
    builder.Configuration.GetSection(IdentityDatabaseRoleOptions.SectionName)
);
builder.Services.AddDbContext<ProductDbContext>(
    (services, options) =>
        options.UseNpgsql(
            services.GetRequiredService<IOptions<DatabaseOptions>>().Value.ConnectionString
        )
);
builder.Services.AddDbContext<IdentityStoreDbContext>(
    (services, options) =>
        options.UseNpgsql(
            services.GetRequiredService<IOptions<DatabaseOptions>>().Value.IdentityConnectionString
        )
);

using var host = builder.Build();
return await DatabaseMigration.RunAsync(host);
