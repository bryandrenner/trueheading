using System.Security.Claims;
using B2cStarter.Api.Access;
using B2cStarter.Api.Joining;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace B2cStarter.Api.Callers;

/// <summary>
/// The internal operations on the caller themselves. One says who's calling, so that the web
/// client greets the user as the API knows them, which proves its path to the API. It's the
/// working example of an operation whose permission the one policy check decides. Another
/// changes their display name, as the example of an operation that changes the signed-in
/// user's own details.
/// </summary>
internal static class CallerEndpoints
{
    // The request's field, as its JSON names it, so that a client's error lands on it.
    private const string DisplayNameField = "displayName";

    public static IEndpointRouteBuilder MapCallers(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/me", Get).WithName("getMe").RequirePermission(ProductScopes.TeamRead);
        endpoints
            .MapPut("/me/display-name", UpdateDisplayNameAsync)
            .WithName("updateDisplayName")
            .WithSummary("Changes what the caller is called, and says who's calling.")
            .WithDescription(
                "The last save wins: it takes no If-Match, since only the caller changes their own name, and sees the change at once."
            )
            .RequirePermission(ProductScopes.UserWrite);

        return endpoints;
    }

    public static Ok<Caller> Get(ClaimsPrincipal caller, CurrentMember member)
    {
        ArgumentNullException.ThrowIfNull(member);

        return TypedResults.Ok(Describe(caller, member.User, member.Membership));
    }

    /// <summary>
    /// Changes the caller's display name, keeping joining's rules for it, and answers with
    /// who's calling, as <see cref="Get"/> does, so that a client can show the new name at
    /// once.
    /// </summary>
    private static async Task<Results<Ok<Caller>, ValidationProblem>> UpdateDisplayNameAsync(
        DisplayNameRequest request,
        ClaimsPrincipal caller,
        CurrentMember member,
        ProductDbContext database,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(member);
        ArgumentNullException.ThrowIfNull(database);

        if (!DisplayName.TryParse(request.DisplayName, out var displayName))
        {
            return FieldProblems.Of([
                new FieldError(DisplayNameField, FieldErrorCodes.Invalid, DisplayName.Refusal),
            ]);
        }

        // The caller's user isn't tracked, since `JoinedUsers` reads it without tracking.
        // `users` has no row-level security, so this filter alone keeps the caller to their
        // own row.
        var user = member.User;
        await database
            .Users.Where(u => u.Id == user.Id)
            .ExecuteUpdateAsync(
                set => set.SetProperty(u => u.DisplayName, displayName.Value),
                cancellationToken
            );
        user.DisplayName = displayName.Value;

        return TypedResults.Ok(Describe(caller, user, member.Membership));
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
            AccessTokens.SubjectOf(caller),
            caller.GetClaim(Claims.Email),
            user.DisplayName,
            new CallerTeam(membership.TeamId, membership.Role)
        );
    }
}
