using B2cStarter.ServiceDefaults;
using B2cStarter.SpaHosting;
using B2cStarter.WebClient;

var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();
builder.AddUserSession();
builder.AddAntiforgeryProtection();
builder.AddApiForwarder();
builder.AddSpaHosting();

var app = builder.Build();
app.UseServiceDefaults();
app.UseAuthentication();

app.MapUserSession();
app.MapAntiforgeryToken();
app.MapApiForwarder();
app.MapSpa();

app.Run();
