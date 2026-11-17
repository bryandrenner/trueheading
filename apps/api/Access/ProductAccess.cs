using System.Security.Claims;
using B2cStarter.Api.Joining;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.HttpResults;

namespace B2cStarter.Api.Access;

/// <summary>
/// Who may use a product operation, decided in one filter, on each product operation's
/// route group: the caller must have joined, and accepted the current terms and privacy
/// policy, then the team they act in, and their membership in it, are resolved, and the
/// one policy check decides the permission that the operation names. The operation runs
/// in one transaction, acting in that team, so that it reads and writes only the team's
/// rows.
/// </summary>
public static class ProductAccess
{
    /// <summary>The <c>code</c> of each problem that a client branches on.</summary>
    public static class Codes
    {
        /// <summary>
        /// The caller's role, in the team they act in, doesn't permit the operation.
        /// </summary>
        public const string PermissionDenied = "permissionDenied";
    }

    /// <summary>The problem's extension that names the scope that the operation needs.</summary>
    public const string PermissionExtensionKey = "permission";

    public static WebApplicationBuilder AddProductAccess(this WebApplicationBuilder builder)
    {
        builder.Services.AddScoped<Members>();
        builder.Services.AddScoped<CurrentMember>();
        builder.Services.AddScoped<PolicyCheck>();
        builder.Services.AddSingleton<IAuthorizationHandler, TeamRoleHandler>();

        return builder;
    }

    /// <summary>
    /// Makes each operation in the group answer a caller who hasn't joined, or hasn't
    /// accepted the current versions, with a <c>joinRequired</c> problem, and a caller
    /// whose role doesn't permit the operation with a <c>permissionDenied</c> one. It gives
    /// the others' user and membership to the operation, through
    /// <see cref="CurrentMember"/>. Each operation in the group names its permission, with
    /// <see cref="RequirePermission"/>.
    /// </summary>
    public static RouteGroupBuilder RequireJoined(this RouteGroupBuilder group)
    {
        group
            .WithMetadata(JoinRequirement.Required)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .AddEndpointFilter(
                async (context, next) =>
                {
                    var http = context.HttpContext;
                    var services = http.RequestServices;
                    var user = await services
                        .GetRequiredService<JoinedUsers>()
                        .FindJoinedAsync(JoinEndpoints.SubjectOf(http.User), http.RequestAborted);
                    if (user is null)
                    {
                        return JoinEndpoints.JoinRequiredProblem();
                    }

                    // One transaction for the whole operation, since the team is set
                    // only for the transaction.
                    var database = services.GetRequiredService<ProductDbContext>();
                    await using var transaction = await database.Database.BeginTransactionAsync(
                        http.RequestAborted
                    );
                    var membership = await services
                        .GetRequiredService<Members>()
                        .ActAsync(user, http.RequestAborted);
                    var member = services.GetRequiredService<CurrentMember>();
                    member.User = user;
                    member.Membership = membership;

                    var result =
                        await AuthorizeAsync(
                            services.GetRequiredService<PolicyCheck>(),
                            http.User,
                            member,
                            http.GetEndpoint()
                        ) ?? await next(context);
                    await transaction.CommitAsync(http.RequestAborted);

                    return result;
                }
            );

        return group;
    }

    /// <summary>Names the permission that the operation needs.</summary>
    public static TBuilder RequirePermission<TBuilder>(this TBuilder builder, Scope scope)
        where TBuilder : IEndpointConventionBuilder => builder.WithMetadata(scope);

    /// <summary>
    /// Decides the permission that <paramref name="endpoint"/> names for the member.
    /// </summary>
    /// <returns>Nothing, if it's permitted, or else the problem to answer with.</returns>
    /// <exception cref="InvalidOperationException">The operation names no permission.</exception>
    public static async Task<ProblemHttpResult?> AuthorizeAsync(
        PolicyCheck policy,
        ClaimsPrincipal caller,
        CurrentMember member,
        Endpoint? endpoint
    )
    {
        ArgumentNullException.ThrowIfNull(policy);
        ArgumentNullException.ThrowIfNull(member);

        var scope =
            endpoint?.Metadata.GetMetadata<Scope>()
            ?? throw new InvalidOperationException(
                $"{endpoint?.DisplayName ?? "The operation"} names no permission. Call RequirePermission on it."
            );

        return await policy.AllowsAsync(caller, member.Membership, scope)
            ? null
            : PermissionDeniedProblem(scope);
    }

    private static ProblemHttpResult PermissionDeniedProblem(Scope scope) =>
        TypedResults.Problem(
            statusCode: StatusCodes.Status403Forbidden,
            title: "Your role in this team doesn't permit this.",
            extensions: new Dictionary<string, object?>
            {
                [ProblemCodes.ExtensionKey] = Codes.PermissionDenied,
                [PermissionExtensionKey] = scope.Name,
            }
        );
}
