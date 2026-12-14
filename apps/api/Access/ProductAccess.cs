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
public static partial class ProductAccess
{
    /// <summary>The <c>code</c> of each problem that a client branches on.</summary>
    public static class Codes
    {
        /// <summary>The caller must join, or accept a newer version, first.</summary>
        public const string JoinRequired = "joinRequired";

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
                    var logger = services
                        .GetRequiredService<ILoggerFactory>()
                        .CreateLogger(typeof(ProductAccess));
                    var subject = AccessTokens.SubjectOf(http.User);
                    var user = await services
                        .GetRequiredService<JoinedUsers>()
                        .FindJoinedAsync(subject, http.RequestAborted);
                    if (user is null)
                    {
                        LogJoinRequired(logger, subject);
                        return JoinRequiredProblem();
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
                            http.GetEndpoint(),
                            logger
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
        Endpoint? endpoint,
        ILogger logger
    )
    {
        ArgumentNullException.ThrowIfNull(policy);
        ArgumentNullException.ThrowIfNull(member);

        var scope =
            endpoint?.Metadata.GetMetadata<Scope>()
            ?? throw new InvalidOperationException(
                $"{endpoint?.DisplayName ?? "The operation"} names no permission. Call RequirePermission on it."
            );

        var membership = member.Membership;
        if (await policy.AllowsAsync(caller, membership, scope))
        {
            return null;
        }

        LogPermissionDenied(
            logger,
            membership.UserId,
            membership.TeamId,
            membership.Role,
            scope.Name
        );
        return PermissionDeniedProblem(scope);
    }

    /// <summary>The problem that tells a caller to join, or accept a newer version, first.</summary>
    public static ProblemHttpResult JoinRequiredProblem() =>
        TypedResults.Problem(
            statusCode: StatusCodes.Status403Forbidden,
            title: "Join, and accept the current terms and privacy policy, first.",
            extensions: new Dictionary<string, object?>
            {
                [ProblemCodes.ExtensionKey] = Codes.JoinRequired,
            }
        );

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

    [LoggerMessage(
        EventId = 1001,
        Level = LogLevel.Warning,
        Message = "Refused user {UserId}, whose role in team {TeamId} is {Role}, since the operation needs {Permission}."
    )]
    private static partial void LogPermissionDenied(
        ILogger logger,
        Guid userId,
        Guid teamId,
        TeamRole role,
        string permission
    );

    // Debug, since it's how the web client learns to ask each new user to join.
    [LoggerMessage(
        EventId = 1002,
        Level = LogLevel.Debug,
        Message = "Refused identity {Subject}, which hasn't joined, or hasn't accepted the current terms and privacy policy."
    )]
    private static partial void LogJoinRequired(ILogger logger, string subject);
}
