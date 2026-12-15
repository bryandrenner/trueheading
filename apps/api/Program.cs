using System.Text.Json;
using System.Text.Json.Serialization;
using B2cStarter.Api;
using B2cStarter.Api.Access;
using B2cStarter.Api.BusinessItems;
using B2cStarter.Api.Callers;
using B2cStarter.Api.Joining;
using B2cStarter.Api.Subitems;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;

var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();
builder.Services.AddApiDocuments();

// A number is a JSON number, rather than also a string, as the web defaults allow, so
// that the OpenAPI documents, and the clients generated from them, say exactly one type.
// An enum is its member's name, in camelCase, as `TeamRole`'s are stored, rather than a
// number, so that a client can read it, and the documents list its values.
builder.Services.ConfigureHttpJsonOptions(json =>
{
    json.SerializerOptions.NumberHandling = JsonNumberHandling.Strict;
    json.SerializerOptions.Converters.Add(new JsonStringEnumConverter(JsonNamingPolicy.CamelCase));
});
builder.AddAccessTokens();
builder.AddJoining();
builder.AddProductAccess();

builder.AddProductDatabase();

var app = builder.Build();
app.UseServiceDefaults();
app.UseAuthentication();
app.UseAuthorization();

var internalOperations = app.MapGroup("/internal")
    .WithGroupName(ApiDocuments.Internal)
    .RequireAuthorization()
    .ProducesProblem(StatusCodes.Status401Unauthorized);
internalOperations.MapJoining();

// The product's operations, which a caller can use once they've joined, as their role in
// the team they act in permits.
internalOperations.MapGroup("").WithTags("Callers").RequireJoined().MapCallers();

// The product's operations for outside consumers too, such as a user's own automation.
app.MapGroup(BusinessItemEndpoints.Path)
    .WithGroupName(ApiDocuments.Public)
    .WithTags("BusinessItems")
    .RequireAuthorization()
    .ProducesProblem(StatusCodes.Status401Unauthorized)
    .RequireJoined()
    .MapBusinessItems();
app.MapGroup(SubitemEndpoints.Path)
    .WithGroupName(ApiDocuments.Public)
    .WithTags("Subitems")
    .RequireAuthorization()
    .ProducesProblem(StatusCodes.Status401Unauthorized)
    .RequireJoined()
    .MapSubitems();

app.Run();
