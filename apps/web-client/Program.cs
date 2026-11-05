using B2cStarter.ServiceDefaults;
using B2cStarter.WebClient;

var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();
builder.AddAntiforgeryProtection();
builder.AddApiForwarder();

if (builder.Environment.IsDevelopment())
{
    builder.AddViteDevServer();
}

var app = builder.Build();
app.UseServiceDefaults();

app.MapAntiforgeryToken();
app.MapApiForwarder();

if (app.Environment.IsDevelopment())
{
    app.MapViteDevServer();
}
else
{
    app.MapSpaBuild();
}

app.Run();
