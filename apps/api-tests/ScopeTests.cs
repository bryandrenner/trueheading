using System.Reflection;
using B2cStarter.Api.Access;
using B2cStarter.Database;

namespace B2cStarter.Api.Tests;

/// <summary>Resource-shaped scopes, which name each permission that an operation needs.</summary>
public sealed class ScopeTests
{
    [Theory]
    [InlineData("team:read")]
    [InlineData("business-items:write")]
    [InlineData("api-keys:read-only")]
    public void New_WithAResourceShapedName_KeepsIt(string name) =>
        Assert.Equal(name, new Scope(name, TeamRole.Viewer).Name);

    [Theory]
    [InlineData("")]
    [InlineData("team")]
    [InlineData("team:")]
    [InlineData(":read")]
    [InlineData("Team:Read")]
    [InlineData("business_items:write")]
    [InlineData("business-items:write:all")]
    [InlineData("-items:write")]
    public void New_WithANameThatIsntResourceShaped_IsABug(string name)
    {
        var error = Assert.Throws<ArgumentException>(() => new Scope(name, TeamRole.Viewer));

        Assert.Contains("resource-shaped", error.Message, StringComparison.Ordinal);
    }

    // Two scopes with one name would make a credential's grant ambiguous.
    [Fact]
    public void ProductScopes_EachHaveTheirOwnName()
    {
        var names = typeof(ProductScopes)
            .GetFields(BindingFlags.Public | BindingFlags.Static)
            .Select(field => Assert.IsType<Scope>(field.GetValue(null)).Name)
            .ToList();

        Assert.NotEmpty(names);
        Assert.Equal(names.Count, names.Distinct(StringComparer.Ordinal).Count());
    }
}
