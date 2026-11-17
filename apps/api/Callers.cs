using System.Security.Claims;
using B2cStarter.Api.Joining;
using B2cStarter.Database;
using Microsoft.AspNetCore.Http.HttpResults;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace B2cStarter.Api;

/// <summary>Who's calling, as their access token and their user say.</summary>
/// <param name="Subject">
/// The ID of their identity, at the identity host, which their user refers to it by.
/// </param>
/// <param name="Email">
/// Their proven email, if their client was granted the <c>email</c> scope, as every
/// first-party client is.
/// </param>
/// <param name="DisplayName">What they asked to be called, when they joined.</param>
public sealed record Caller(string Subject, string? Email, string DisplayName);

/// <summary>
/// An internal operation that says who's calling, so that the web client greets the user
/// as the API knows them, which proves its path to the API.
/// </summary>
public static class Callers
{
    public static IEndpointRouteBuilder MapCallers(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/me", Get).WithName("getMe");

        return endpoints;
    }

    public static Ok<Caller> Get(ClaimsPrincipal caller, CurrentUser user) =>
        TypedResults.Ok(Describe(caller, user.User));

    /// <summary>Who the caller is, from their access token and their user.</summary>
    public static Caller Describe(ClaimsPrincipal caller, User user)
    {
        ArgumentNullException.ThrowIfNull(user);

        return new Caller(
            JoinEndpoints.SubjectOf(caller),
            caller.GetClaim(Claims.Email),
            user.DisplayName
        );
    }
}
