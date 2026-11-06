using B2cStarter.ServiceDefaults;
using B2cStarter.SpaHosting;
using B2cStarter.WebClient;

var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();
builder.AddAntiforgeryProtection();
builder.AddApiForwarder();
builder.AddSpaHosting();

var app = builder.Build();
app.UseServiceDefaults();

app.MapAntiforgeryToken();
app.MapApiForwarder();
app.MapSpa();

app.Run();
