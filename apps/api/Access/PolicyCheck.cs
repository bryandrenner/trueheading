using System.Security.Claims;
using B2cStarter.Database;
using Microsoft.AspNetCore.Authorization;

namespace B2cStarter.Api.Access;

/// <summary>
/// The one policy check: whether a member has a permission, in the team they
/// act in. Every permission is decided here, through ASP.NET Core's authorization, so that
/// roles, sharing, and per-resource permissions can later change in one place, such as by
/// adding a handler of <see cref="ScopeRequirement"/> that asks OpenFGA.
/// </summary>
internal sealed class PolicyCheck(IAuthorizationService authorization)
{
    public async Task<bool> AllowsAsync(ClaimsPrincipal caller, Membership membership, Scope scope)
    {
        var result = await authorization.AuthorizeAsync(
            caller,
            membership,
            new ScopeRequirement(scope)
        );

        return result.Succeeded;
    }
}

/// <summary>That the caller has the permission that <see cref="Scope"/> names.</summary>
internal sealed record ScopeRequirement(Scope Scope) : IAuthorizationRequirement;

/// <summary>
/// Grants a scope to a member whose role is at least the scope's minimum.
/// </summary>
internal sealed class TeamRoleHandler : AuthorizationHandler<ScopeRequirement, Membership>
{
    protected override Task HandleRequirementAsync(
        AuthorizationHandlerContext context,
        ScopeRequirement requirement,
        Membership resource
    )
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(requirement);
        ArgumentNullException.ThrowIfNull(resource);

        if (TeamRoles.IsAtLeast(resource.Role, requirement.Scope.MinimumRole))
        {
            context.Succeed(requirement);
        }

        return Task.CompletedTask;
    }
}
