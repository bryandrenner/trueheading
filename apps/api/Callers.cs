using System.Security.Claims;
using B2cStarter.Api.Access;
using B2cStarter.Api.Joining;
using B2cStarter.Database;
using Microsoft.AspNetCore.Http.HttpResults;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace B2cStarter.Api;

/// <summary>Who's calling, as their access token, their user, and their membership say.</summary>
/// <param name="Subject">
/// The ID of their identity, at the identity host, which their user refers to it by.
/// </param>
/// <param name="Email">
/// Their proven email, if their client was granted the <c>email</c> scope, as every
/// first-party client is.
/// </param>
/// <param name="DisplayName">What they asked to be called, when they joined.</param>
/// <param name="Team">The team they act in, and their role in it.</param>
public sealed record Caller(string Subject, string? Email, string DisplayName, CallerTeam Team);

/// <summary>The team that the caller acts in.</summary>
/// <param name="Id">The team's ID.</param>
/// <param name="Role">The caller's role in it.</param>
public sealed record CallerTeam(Guid Id, TeamRole Role);

/// <summary>
/// An internal operation that says who's calling, so that the web client greets the user
/// as the API knows them, which proves its path to the API. It's the working example of
/// an operation whose permission the one policy check decides.
/// </summary>
public static class Callers
{
    public static IEndpointRouteBuilder MapCallers(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/me", Get).WithName("getMe").RequirePermission(ProductScopes.TeamRead);

        return endpoints;
    }

    public static Ok<Caller> Get(ClaimsPrincipal caller, CurrentMember member)
    {
        ArgumentNullException.ThrowIfNull(member);

        return TypedResults.Ok(Describe(caller, member.User, member.Membership));
    }

    /// <summary>
    /// Who the caller is, from their access token, their user, and their membership in the
    /// team they act in.
    /// </summary>
    public static Caller Describe(ClaimsPrincipal caller, User user, Membership membership)
    {
        ArgumentNullException.ThrowIfNull(user);
        ArgumentNullException.ThrowIfNull(membership);

        return new Caller(
            JoinEndpoints.SubjectOf(caller),
            caller.GetClaim(Claims.Email),
            user.DisplayName,
            new CallerTeam(membership.TeamId, membership.Role)
        );
    }
}
