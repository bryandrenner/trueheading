using B2cStarter.Api;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();
builder.Services.AddApiDocuments();
builder.AddAccessTokens();

builder.Services.AddValidatedOptions<DatabaseOptions>(builder.Configuration);
builder.Services.AddDbContext<ProductDbContext>(
    (services, options) =>
        options.UseNpgsql(
            services.GetRequiredService<IOptions<DatabaseOptions>>().Value.ConnectionString
        )
);

// Untagged, so `/health` runs it, and `/alive` doesn't, so that an outage of the
// database doesn't get a healthy process restarted.
builder.Services.AddHealthChecks().AddDbContextCheck<ProductDbContext>("database");

var app = builder.Build();
app.UseServiceDefaults();
app.UseAuthentication();
app.UseAuthorization();

app.MapGroup("/internal")
    .WithGroupName(ApiDocuments.Internal)
    .RequireAuthorization()
    .ProducesProblem(StatusCodes.Status401Unauthorized)
    .MapCallers();

app.Run();
