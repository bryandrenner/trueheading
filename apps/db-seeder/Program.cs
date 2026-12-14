using B2cStarter.Database;
using B2cStarter.DbSeeder;
using B2cStarter.IdentityStore;
using B2cStarter.ServiceDefaults;

var builder = Host.CreateApplicationBuilder(args);
builder.AddServiceDefaults();
builder.AddProductDatabase();
builder.AddIdentityStoreDatabase();
builder.Services.AddValidatedOptions<SeedOptions>(
    builder.Configuration.GetSection(SeedOptions.SectionName)
);
builder.Services.AddValidatedOptions<JoinRequirements>(JoinRequirements.FromApiSettings());

using var host = builder.Build();
return await DatabaseSeeding.RunAsync(host);
