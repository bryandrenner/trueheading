using System.Text.Json.Serialization;
using B2cStarter.Api;
using B2cStarter.Api.Joining;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();
builder.Services.AddApiDocuments();

// A number is a JSON number, rather than also a string, as the web defaults allow, so
// that the OpenAPI documents, and the clients generated from them, say exactly one type.
builder.Services.ConfigureHttpJsonOptions(json =>
    json.SerializerOptions.NumberHandling = JsonNumberHandling.Strict
);
builder.AddAccessTokens();
builder.AddJoining();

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

var internalOperations = app.MapGroup("/internal")
    .WithGroupName(ApiDocuments.Internal)
    .RequireAuthorization()
    .ProducesProblem(StatusCodes.Status401Unauthorized);
internalOperations.MapJoining();

// The product's operations, which a caller can use once they've joined.
internalOperations.MapGroup("").RequireJoined().MapCallers();

app.Run();
