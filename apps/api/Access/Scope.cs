using System.Text.RegularExpressions;
using B2cStarter.Database;

namespace B2cStarter.Api.Access;

/// <summary>
/// A permission that an operation needs, named as a resource-shaped scope: the resource it
/// reaches, and what it does there, such as <c>business-items:write</c>, so that a new
/// resource gets new scopes, and credentials already issued, such as personal API keys,
/// keep working as the product grows. An operation names its permission with
/// <c>RequirePermission</c>.
/// </summary>
internal sealed partial record Scope
{
    /// <param name="name">
    /// The resource, in lowercase words joined by hyphens, plural for a collection, then
    /// <c>:</c> and the action, such as <c>read</c> or <c>write</c>.
    /// </param>
    /// <param name="minimumRole">
    /// The lowest role, in the team the caller acts in, that the permission is granted to.
    /// </param>
    public Scope(string name, TeamRole minimumRole)
    {
        if (!NamePattern().IsMatch(name))
        {
            throw new ArgumentException(
                $"'{name}' isn't resource-shaped, such as 'business-items:write'.",
                nameof(name)
            );
        }

        Name = name;
        MinimumRole = minimumRole;
    }

    public string Name { get; }

    public TeamRole MinimumRole { get; }

    public override string ToString() => Name;

    [GeneratedRegex("^[a-z]+(-[a-z]+)*:[a-z]+(-[a-z]+)*$", RegexOptions.CultureInvariant)]
    private static partial Regex NamePattern();
}

/// <summary>
/// Each scope that an operation can need: the product's own, rather than the OIDC scopes,
/// such as <c>email</c>, that a client asks the identity host for.
/// </summary>
internal static class ProductScopes
{
    /// <summary>Reading the team that the caller acts in, and their place in it.</summary>
    public static readonly Scope TeamRead = new("team:read", TeamRole.Viewer);

    /// <summary>
    /// Changing the caller's own user, such as their display name. It's the user's, not the
    /// team's, so even a viewer has it.
    /// </summary>
    public static readonly Scope UserWrite = new("user:write", TeamRole.Viewer);

    /// <summary>Reading the team's BusinessItems.</summary>
    public static readonly Scope BusinessItemsRead = new("business-items:read", TeamRole.Viewer);

    /// <summary>Adding and changing the team's BusinessItems.</summary>
    public static readonly Scope BusinessItemsWrite = new("business-items:write", TeamRole.Member);

    /// <summary>Reading the subitems of the team's BusinessItems.</summary>
    public static readonly Scope SubitemsRead = new("subitems:read", TeamRole.Viewer);

    /// <summary>Adding and changing the subitems of the team's BusinessItems.</summary>
    public static readonly Scope SubitemsWrite = new("subitems:write", TeamRole.Member);
}
