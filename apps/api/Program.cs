using B2cStarterRepo.Api;
using B2cStarterRepo.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();
builder.Services.AddApiDocuments();

var app = builder.Build();
app.UseServiceDefaults();

app.MapGroup("/internal").WithGroupName(ApiDocuments.Internal).MapGreetings();

app.Run();
