using System.Security.Claims;
using B2cStarter.Api.Access;
using B2cStarter.Api.Joining;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Logging.Testing;

namespace B2cStarter.Api.Tests;

/// <summary>
/// Who may use a product operation: the one policy check, through the API's own
/// authorization services, and each operation's naming of its permission. Resolving the
/// caller's team needs a database, so it's in <c>apps/api-database-tests</c>.
/// </summary>
public sealed class ProductAccessTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static readonly ClaimsPrincipal Caller = new(
        new ClaimsIdentity([new Claim("sub", TestTokens.Subject)], "test")
    );

    public static TheoryData<TeamRole, TeamRole> RolesAndMinimums
    {
        get
        {
            var data = new TheoryData<TeamRole, TeamRole>();
            foreach (var role in Enum.GetValues<TeamRole>())
            {
                foreach (var minimum in Enum.GetValues<TeamRole>())
                {
                    data.Add(role, minimum);
                }
            }

            return data;
        }
    }

    [Theory]
    [MemberData(nameof(RolesAndMinimums))]
    public async Task PolicyCheck_GrantsAScope_ToEachRoleAtLeastItsMinimum(
        TeamRole role,
        TeamRole minimum
    )
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var policy = scope.ServiceProvider.GetRequiredService<PolicyCheck>();

        var allowed = await policy.AllowsAsync(
            Caller,
            MembershipAs(role),
            new Scope("things:do", minimum)
        );

        Assert.Equal(TeamRoles.IsAtLeast(role, minimum), allowed);
    }

    [Fact]
    public async Task Authorize_WhenTheRoleIsEnough_LetsTheOperationRun()
    {
        await using var scope = factory.Services.CreateAsyncScope();

        var problem = await ProductAccess.AuthorizeAsync(
            scope.ServiceProvider.GetRequiredService<PolicyCheck>(),
            Caller,
            MemberAs(TeamRole.Member),
            EndpointNeeding(new Scope("business-items:write", TeamRole.Member)),
            NullLogger.Instance
        );

        Assert.Null(problem);
    }

    [Fact]
    public async Task Authorize_WhenTheRoleIsntEnough_GetsAPermissionDeniedProblem_NamingTheScope_AndIsLogged()
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var member = MemberAs(TeamRole.Viewer);
        var logger = new FakeLogger();

        var problem = await ProductAccess.AuthorizeAsync(
            scope.ServiceProvider.GetRequiredService<PolicyCheck>(),
            Caller,
            member,
            EndpointNeeding(new Scope("business-items:write", TeamRole.Member)),
            logger
        );

        Assert.NotNull(problem);
        Assert.Equal(StatusCodes.Status403Forbidden, problem.StatusCode);
        Assert.Equal(
            ProductAccess.Codes.PermissionDenied,
            problem.ProblemDetails.Extensions[ProblemCodes.ExtensionKey]
        );
        Assert.Equal(
            "business-items:write",
            problem.ProblemDetails.Extensions[ProductAccess.PermissionExtensionKey]
        );

        // By their ID, and never by their name.
        var logged = Assert.Single(logger.Collector.GetSnapshot());
        Assert.Equal(LogLevel.Warning, logged.Level);
        Assert.Contains($"{member.Membership.UserId}", logged.Message, StringComparison.Ordinal);
        Assert.Contains("business-items:write", logged.Message, StringComparison.Ordinal);
        Assert.DoesNotContain(member.User.DisplayName, logged.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Authorize_AnOperationThatNamesNoPermission_IsABug()
    {
        await using var scope = factory.Services.CreateAsyncScope();

        var error = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            ProductAccess.AuthorizeAsync(
                scope.ServiceProvider.GetRequiredService<PolicyCheck>(),
                Caller,
                MemberAs(TeamRole.Owner),
                new Endpoint(_ => Task.CompletedTask, EndpointMetadataCollection.Empty, "GET /x"),
                NullLogger.Instance
            )
        );

        Assert.Contains("RequirePermission", error.Message, StringComparison.Ordinal);
    }

    // So that no product operation reaches a team's data without a permission decided.
    [Fact]
    public void EveryOperationThatRequiresAJoinedCaller_NamesItsPermission()
    {
        var endpoints = factory
            .Services.GetRequiredService<EndpointDataSource>()
            .Endpoints.OfType<RouteEndpoint>()
            .Where(endpoint => endpoint.Metadata.GetMetadata<JoinRequirement>()?.IsRequired == true)
            .ToList();

        Assert.NotEmpty(endpoints);
        Assert.All(
            endpoints,
            endpoint =>
                Assert.True(
                    endpoint.Metadata.GetMetadata<Scope>() is not null,
                    $"{endpoint.DisplayName} doesn't name the permission it needs. "
                        + "Call RequirePermission on it, with one of ProductScopes."
                )
        );
    }

    [Fact]
    public void CurrentMember_OfAnOperationThatDoesntRequireJoining_IsABug()
    {
        var member = new CurrentMember();

        var userError = Assert.Throws<InvalidOperationException>(() => member.User);
        var membershipError = Assert.Throws<InvalidOperationException>(() => member.Membership);

        Assert.Contains("RequireJoined", userError.Message, StringComparison.Ordinal);
        Assert.Contains("RequireJoined", membershipError.Message, StringComparison.Ordinal);
    }

    private static Membership MembershipAs(TeamRole role) =>
        new()
        {
            Id = Guid.CreateVersion7(TestTokens.Now),
            TeamId = Guid.CreateVersion7(TestTokens.Now),
            UserId = Guid.CreateVersion7(TestTokens.Now),
            Role = role,
            CreatedAt = TestTokens.Now,
        };

    private static CurrentMember MemberAs(TeamRole role) =>
        new()
        {
            User = new User
            {
                Id = Guid.CreateVersion7(TestTokens.Now),
                Subject = TestTokens.Subject,
                DisplayName = "Ada",
                AttestedMinimumAge = 18,
                AgeAttestedAt = TestTokens.Now,
                JoinedAt = TestTokens.Now,
            },
            Membership = MembershipAs(role),
        };

    private static Endpoint EndpointNeeding(Scope scope) =>
        new(_ => Task.CompletedTask, new EndpointMetadataCollection(scope), "POST /x");
}
