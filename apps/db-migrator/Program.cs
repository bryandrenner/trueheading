using B2cStarter.Database;
using B2cStarter.DbMigrator;
using B2cStarter.IdentityStore;
using B2cStarter.ServiceDefaults;

var builder = Host.CreateApplicationBuilder(args);
builder.AddServiceDefaults();
builder.AddProductDatabase();
builder.AddIdentityStoreDatabase();
builder.Services.AddValidatedOptions<ApiDatabaseRoleOptions>(
    builder.Configuration.GetSection(ApiDatabaseRoleOptions.SectionName)
);
builder.Services.AddValidatedOptions<IdentityDatabaseRoleOptions>(
    builder.Configuration.GetSection(IdentityDatabaseRoleOptions.SectionName)
);

using var host = builder.Build();
return await DatabaseMigration.RunAsync(host);
