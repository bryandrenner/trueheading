using B2cStarter.Identity;
using B2cStarter.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();
builder.AddIdentityStore();
builder.AddOidcServer();
builder.AddOidcClientRegistration();

var app = builder.Build();
app.UseServiceDefaults();

// OpenIddict's server handles its own endpoints, such as discovery and the token
// endpoint, as an authentication handler, so this comes before them.
app.UseAuthentication();

app.MapOidcEndpoints();

app.Run();
