using B2cStarter.Database;
using B2cStarter.DbSeeder;
using B2cStarter.IdentityStore;
using B2cStarter.ServiceDefaults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

var builder = Host.CreateApplicationBuilder(args);
builder.AddServiceDefaults();
builder.Services.AddValidatedOptions<DatabaseOptions>(builder.Configuration);
builder.Services.AddValidatedOptions<SeedOptions>(
    builder.Configuration.GetSection(SeedOptions.SectionName)
);
builder.Services.AddValidatedOptions<JoinRequirements>(JoinRequirements.FromApiSettings());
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
return await DatabaseSeeding.RunAsync(host);
