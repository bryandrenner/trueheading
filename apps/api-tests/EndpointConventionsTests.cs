using B2cStarter.Api.Access;
using B2cStarter.Api.Joining;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.Extensions.DependencyInjection;

namespace B2cStarter.Api.Tests;

/// <summary>
/// The conventions that every operation's mapping follows, whichever feature it's in: its
/// access, its OpenAPI document, its name, and its path.
/// </summary>
public sealed class EndpointConventionsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    // The health checks, from the service defaults, which are no operations of the API's.
    private static readonly string[] HealthPaths =
    [
        ServiceDefaultsExtensions.HealthPath,
        ServiceDefaultsExtensions.AlivePath,
    ];

    // The fallback policy requires a signed-in caller of an operation that says nothing,
    // but saying so makes each operation's access a decision that its author made.
    [Fact]
    public void EveryOperation_RequiresASignedInCaller_OrIsMarkedAnonymous() =>
        AssertEach(
            Endpoints(),
            endpoint =>
                endpoint.Metadata.GetMetadata<IAllowAnonymous>() is not null
                || endpoint.Metadata.GetMetadata<IAuthorizeData>() is not null,
            "neither requires authorization nor allows anonymous callers. "
                + "Call RequireAuthorization or AllowAnonymous on it, or on its route group."
        );

    // So that no product operation forgets to ask whether its caller has joined.
    [Fact]
    public void EverySignedInOperation_SaysWhetherItsCallerMustHaveJoined() =>
        AssertEach(
            Endpoints().Where(endpoint => endpoint.Metadata.GetMetadata<IAllowAnonymous>() is null),
            endpoint => endpoint.Metadata.GetMetadata<JoinRequirement>() is not null,
            "doesn't say whether its caller must have joined. "
                + "Map it in a route group that calls RequireJoined."
        );

    // So that no product operation reaches a team's data without a permission decided.
    [Fact]
    public void EveryOperationThatRequiresAJoinedCaller_NamesItsPermission() =>
        AssertEach(
            Endpoints()
                .Where(endpoint =>
                    endpoint.Metadata.GetMetadata<JoinRequirement>()?.IsRequired == true
                ),
            endpoint => endpoint.Metadata.GetMetadata<Scope>() is not null,
            "doesn't name the permission it needs. "
                + "Call RequirePermission on it, with one of ProductScopes."
        );

    // An operation in neither document gets no client type, and nothing else says so.
    [Fact]
    public void EveryOperation_NamesItsOpenApiDocument() =>
        AssertEach(
            Operations(),
            endpoint => DocumentOf(endpoint) is ApiDocuments.Public or ApiDocuments.Internal,
            "is in neither OpenAPI document. Map it in a route group that calls "
                + "WithGroupName, with ApiDocuments.Public or ApiDocuments.Internal."
        );

    // The generated clients key each operation by its name.
    [Fact]
    public void EveryOperation_HasAName() =>
        AssertEach(
            Operations(),
            endpoint => endpoint.Metadata.GetMetadata<IEndpointNameMetadata>() is not null,
            "has no name. Call WithName on it, with its operation's ID, such as getBusinessItem."
        );

    // So that a path says whether outside consumers may rely on it.
    [Fact]
    public void EveryOperation_IsUnderInternal_ExactlyWhenItsDocumentIsInternal() =>
        AssertEach(
            Operations(),
            endpoint =>
                IsUnderInternal(endpoint) == (DocumentOf(endpoint) == ApiDocuments.Internal),
            "has a path that doesn't fit its OpenAPI document. Map an operation of ApiDocuments.Internal "
                + "under /internal, and one of ApiDocuments.Public anywhere else."
        );

    private List<RouteEndpoint> Endpoints() =>
        [
            .. factory
                .Services.GetRequiredService<EndpointDataSource>()
                .Endpoints.OfType<RouteEndpoint>(),
        ];

    private IEnumerable<RouteEndpoint> Operations() =>
        Endpoints().Where(endpoint => !HealthPaths.Contains(endpoint.RoutePattern.RawText));

    private static string? DocumentOf(RouteEndpoint endpoint) =>
        endpoint.Metadata.GetMetadata<IEndpointGroupNameMetadata>()?.EndpointGroupName;

    private static bool IsUnderInternal(RouteEndpoint endpoint) =>
        endpoint.RoutePattern.PathSegments is [var first, ..]
        && first.Parts is [RoutePatternLiteralPart { Content: "internal" }];

    private static void AssertEach(
        IEnumerable<RouteEndpoint> endpoints,
        Func<RouteEndpoint, bool> follows,
        string problem
    )
    {
        var checkedEndpoints = endpoints.ToList();

        Assert.NotEmpty(checkedEndpoints);
        Assert.All(
            checkedEndpoints,
            endpoint => Assert.True(follows(endpoint), $"{endpoint.DisplayName} {problem}")
        );
    }
}
