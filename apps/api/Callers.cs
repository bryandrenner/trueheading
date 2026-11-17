using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace B2cStarter.Api;

/// <summary>Who's calling, as their access token says.</summary>
/// <param name="Subject">
/// The ID of their identity, at the identity host, which the product's users will refer to
/// it by.
/// </param>
/// <param name="Email">
/// Their proven email, if their client was granted the <c>email</c> scope, as every
/// first-party client is.
/// </param>
public sealed record Caller(string Subject, string? Email);

/// <summary>
/// An internal operation that says who's calling, so that the web client shows who's
/// signed in as the API sees them, which proves its path to the API.
/// </summary>
public static class Callers
{
    public static IEndpointRouteBuilder MapCallers(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/me", Get).WithName("getMe");

        return endpoints;
    }

    // The identity host gives every access token a subject, and OpenIddict refuses one
    // without, so its absence is a bug.
    public static Ok<Caller> Get(ClaimsPrincipal caller) =>
        TypedResults.Ok(
            new Caller(
                caller.GetClaim(Claims.Subject)
                    ?? throw new InvalidOperationException("The access token names no subject."),
                caller.GetClaim(Claims.Email)
            )
        );
}
