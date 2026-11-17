using System.Security.Claims;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.Extensions.Options;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace B2cStarter.Api.Joining;

/// <summary>
/// Joining the product, once signed in for the first time: a person gives a display name,
/// attests that they're at least the minimum age, and accepts the terms and the privacy
/// policy, then gets a user, a personal team, and an owner membership. Until they have,
/// and whenever a newer version of either document awaits their acceptance, the
/// product's operations answer with a <c>joinRequired</c> problem.
/// </summary>
public static class JoinEndpoints
{
    public const string JoinPath = "/join";
    public const string LegalAcceptancesPath = "/legal-acceptances";

    /// <summary>The <c>code</c> of each problem that a client branches on.</summary>
    public static class Codes
    {
        /// <summary>The caller must join, or accept a newer version, first.</summary>
        public const string JoinRequired = "joinRequired";

        /// <summary>
        /// The caller accepted a version that's no longer current, so must read the
        /// current one first.
        /// </summary>
        public const string LegalDocumentsChanged = "legalDocumentsChanged";
    }

    public static WebApplicationBuilder AddJoining(this WebApplicationBuilder builder)
    {
        // Here, so that an API that can't normalize what users type stops before it
        // serves anyone.
        DisplayName.EnsureNormalizationWorks();

        builder.Services.AddValidatedOptions<JoinOptions>(
            builder.Configuration.GetSection(JoinOptions.SectionName)
        );
        builder.Services.AddScoped<JoinedUsers>();
        builder.Services.AddScoped<CurrentUser>();

        return builder;
    }

    /// <summary>
    /// Maps the operations that a caller who hasn't joined may use: to learn what joining
    /// asks, to join, and to accept a newer version.
    /// </summary>
    public static IEndpointRouteBuilder MapJoining(this IEndpointRouteBuilder endpoints)
    {
        endpoints
            .MapGet(JoinPath, GetStatusAsync)
            .WithName("getJoinStatus")
            .WithMetadata(JoinRequirement.NotRequired);
        endpoints
            .MapPost(JoinPath, JoinAsync)
            .WithName("join")
            .ProducesProblem(StatusCodes.Status409Conflict)
            .WithMetadata(JoinRequirement.NotRequired);
        endpoints
            .MapPost(LegalAcceptancesPath, AcceptAsync)
            .WithName("acceptLegalDocuments")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .WithMetadata(JoinRequirement.NotRequired);

        return endpoints;
    }

    /// <summary>
    /// Makes each operation in the group answer a caller who hasn't joined, or hasn't
    /// accepted the current versions, with a <c>joinRequired</c> problem, and gives the
    /// others' user to the operation, through <see cref="CurrentUser"/>.
    /// </summary>
    public static RouteGroupBuilder RequireJoined(this RouteGroupBuilder group)
    {
        group
            .WithMetadata(JoinRequirement.Required)
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .AddEndpointFilter(
                async (context, next) =>
                {
                    var services = context.HttpContext.RequestServices;
                    var user = await services
                        .GetRequiredService<JoinedUsers>()
                        .FindJoinedAsync(
                            SubjectOf(context.HttpContext.User),
                            context.HttpContext.RequestAborted
                        );
                    if (user is null)
                    {
                        return JoinRequiredProblem();
                    }

                    services.GetRequiredService<CurrentUser>().User = user;
                    return await next(context);
                }
            );

        return group;
    }

    /// <summary>The subject of the caller's access token: their identity's ID.</summary>
    // The identity host gives every access token a subject, and OpenIddict refuses one
    // without, so its absence is a bug.
    public static string SubjectOf(ClaimsPrincipal caller) =>
        caller.GetClaim(Claims.Subject)
        ?? throw new InvalidOperationException("The access token names no subject.");

    private static async Task<Ok<JoinStatus>> GetStatusAsync(
        ClaimsPrincipal caller,
        JoinedUsers users,
        CancellationToken cancellationToken
    ) => TypedResults.Ok(await users.StatusAsync(SubjectOf(caller), cancellationToken));

    private static async Task<
        Results<Created<Caller>, Ok<Caller>, ValidationProblem, ProblemHttpResult>
    > JoinAsync(
        JoinRequest request,
        ClaimsPrincipal caller,
        JoinedUsers users,
        IOptions<JoinOptions> options,
        CancellationToken cancellationToken
    )
    {
        switch (JoinRules.CheckJoin(request, options.Value))
        {
            case JoinRules.Check.Invalid invalid:
                return TypedResults.ValidationProblem(invalid.Errors);
            case JoinRules.Check.Valid { DisplayName: { } displayName }:
                var (user, created) = await users.JoinAsync(
                    SubjectOf(caller),
                    displayName,
                    cancellationToken
                );
                var joined = Callers.Describe(caller, user);
                return created
                    ? TypedResults.Created("/internal/me", joined)
                    : TypedResults.Ok(joined);
            case JoinRules.Check.Outdated:
                return LegalDocumentsChangedProblem();
            default:
                throw new InvalidOperationException("A valid request to join has a display name.");
        }
    }

    private static async Task<Results<NoContent, ValidationProblem, ProblemHttpResult>> AcceptAsync(
        LegalAcceptanceRequest request,
        ClaimsPrincipal caller,
        JoinedUsers users,
        IOptions<JoinOptions> options,
        CancellationToken cancellationToken
    )
    {
        switch (JoinRules.CheckAcceptance(request, options.Value))
        {
            case JoinRules.Check.Invalid invalid:
                return TypedResults.ValidationProblem(invalid.Errors);
            case JoinRules.Check.Valid valid:
                return await users.AcceptAsync(SubjectOf(caller), valid.Accepted, cancellationToken)
                    ? TypedResults.NoContent()
                    : JoinRequiredProblem();
            default:
                return LegalDocumentsChangedProblem();
        }
    }

    private static ProblemHttpResult JoinRequiredProblem() =>
        TypedResults.Problem(
            statusCode: StatusCodes.Status403Forbidden,
            title: "Join, and accept the current terms and privacy policy, first.",
            extensions: new Dictionary<string, object?>
            {
                [ProblemCodes.ExtensionKey] = Codes.JoinRequired,
            }
        );

    private static ProblemHttpResult LegalDocumentsChangedProblem() =>
        TypedResults.Problem(
            statusCode: StatusCodes.Status409Conflict,
            title: "The terms or the privacy policy has a newer version. Read it, then accept it.",
            extensions: new Dictionary<string, object?>
            {
                [ProblemCodes.ExtensionKey] = Codes.LegalDocumentsChanged,
            }
        );
}

/// <summary>
/// Whether an operation needs a caller who has joined, which each signed-in operation
/// declares, through <see cref="JoinEndpoints.RequireJoined"/> or
/// <see cref="JoinEndpoints.MapJoining"/>, and a test enforces.
/// </summary>
public sealed class JoinRequirement
{
    public static readonly JoinRequirement Required = new(true);
    public static readonly JoinRequirement NotRequired = new(false);

    private JoinRequirement(bool isRequired) => IsRequired = isRequired;

    public bool IsRequired { get; }
}
