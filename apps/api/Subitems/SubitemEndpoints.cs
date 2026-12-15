using B2cStarter.Api.Access;
using B2cStarter.Api.Paging;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Subitems;

/// <summary>
/// The operations on a BusinessItem's subitems, in the <c>public</c> document: the exemplar
/// of a child entity's. Each acts in the caller's team, so another team's business item, and
/// its subitems, aren't found, rather than forbidden, which would say that they exist. Only
/// a finished subitem's canonical ID and month are unique, among its business item's
/// finished subitems, so another business item's may have them, and a draft may take any.
/// A draft's canonical ID can change until it's finished.
/// </summary>
internal static partial class SubitemEndpoints
{
    /// <summary>
    /// Under the business item's own path, by its ID, as each entity is named in the API.
    /// </summary>
    public const string Path = "/business-items/{businessItemId:guid}/subitems";

    private const string IfMatchDescription =
        "Give the subitem's `ETag`, such as `\"3\"`, as `If-Match`, so that it changes only the version that you read. It's a `428` without one, and a `412`, which changes nothing, once the subitem has a newer version.";

    public static IEndpointRouteBuilder MapSubitems(this IEndpointRouteBuilder endpoints)
    {
        endpoints
            .MapPost("", CreateAsync)
            .WithName("createSubitem")
            .WithSummary("Adds a subitem to a BusinessItem.")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .RequirePermission(ProductScopes.SubitemsWrite);
        endpoints
            .MapGet("/{id:guid}", GetAsync)
            .WithName("getSubitem")
            .WithSummary("A subitem of a BusinessItem, by its ID.")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .RequirePermission(ProductScopes.SubitemsRead);
        endpoints
            .MapPut("/{id:guid}", UpdateAsync)
            .WithName("updateSubitem")
            .WithSummary("Replaces every field of a subitem of a BusinessItem.")
            .WithDescription(
                $"{IfMatchDescription} A subitem that's a draft before the update takes its `canonicalId`, which may finish it. A finished subitem's can't be changed, so it's kept when it's left out, and is an error whose code is `{SubitemErrorCodes.Unchangeable}` when it's another."
            )
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status412PreconditionFailed)
            .ProducesProblem(StatusCodes.Status428PreconditionRequired)
            .RequirePermission(ProductScopes.SubitemsWrite);
        endpoints
            .MapGet("", ListAsync)
            .WithName("listSubitems")
            .WithSummary(
                "A BusinessItem's finished subitems, or its drafts, that every filter matches, a page at a time."
            )
            .WithDescription(
                $"`canonicalId` ignores case. Drafts are listed only when `draft` is `true`, and then alone. `sort` is `month` or `{SubitemSort.UpdatedAtName}`, with a hyphen before it for the latest first, such as `-month`, and is `{SubitemSort.Default}` when left out. A draft's empty month comes after every month, and so first when descending. `limit` is {SubitemListQuery.DefaultLimit} when left out, and at most {SubitemListQuery.MaxLimit}. Give a page's `nextCursor` as `cursor`, with the same BusinessItem, sort, and filters, for the next page. No page repeats or skips a subitem while others are added."
            )
            .ProducesProblem(StatusCodes.Status404NotFound)
            .RequirePermission(ProductScopes.SubitemsRead);

        return endpoints;
    }

    private static async Task<
        Results<Created<SubitemResponse>, ValidationProblem, ProblemHttpResult>
    > CreateAsync(
        Guid businessItemId,
        SubitemRequest request,
        CurrentMember member,
        ProductDbContext database,
        TimeProvider clock,
        ILoggerFactory loggers,
        HttpContext http,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(member);

        var businessItem = await database
            .BusinessItems.AsNoTracking()
            .SingleOrDefaultAsync(i => i.Id == businessItemId, cancellationToken);
        if (businessItem is null)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound);
        }

        if (!SubitemContent.TryParse(request.ToFields(), out var content, out var errors))
        {
            return FieldProblems.Of(errors);
        }

        // Each that's taken, together, though the unique indexes are what decide, below,
        // when another save takes one first.
        var taken = await SubitemUniqueness.TakenAsync(
            database,
            businessItem.Id,
            content,
            exceptId: null,
            cancellationToken
        );
        if (taken.Count > 0)
        {
            return FieldProblems.Of(taken);
        }

        var now = clock.GetUtcNow();
        var subitem = Subitem.Create(
            Guid.CreateVersion7(now),
            businessItem,
            content,
            WriteOf(now, member, http)
        );
        database.Subitems.Add(subitem);
        if (await SaveAsync(database, subitem, loggers, cancellationToken) is { } takenField)
        {
            return FieldProblems.Of([SubitemUniqueness.TakenError(takenField)]);
        }

        EntityVersions.Set(http.Response, subitem.Version);
        return TypedResults.Created(
            $"/business-items/{businessItem.Id}/subitems/{subitem.Id}",
            SubitemResponse.From(subitem)
        );
    }

    private static async Task<Results<Ok<SubitemResponse>, ProblemHttpResult>> GetAsync(
        Guid businessItemId,
        Guid id,
        ProductDbContext database,
        HttpContext http,
        CancellationToken cancellationToken
    )
    {
        var subitem = await database
            .Subitems.AsNoTracking()
            .SingleOrDefaultAsync(
                s => s.BusinessItemId == businessItemId && s.Id == id,
                cancellationToken
            );
        if (subitem is null)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound);
        }

        EntityVersions.Set(http.Response, subitem.Version);
        return TypedResults.Ok(SubitemResponse.From(subitem));
    }

    private static async Task<
        Results<Ok<SubitemResponse>, ValidationProblem, ProblemHttpResult>
    > UpdateAsync(
        Guid businessItemId,
        Guid id,
        [FromHeader(Name = "If-Match")] string? ifMatch,
        SubitemUpdateRequest request,
        CurrentMember member,
        ProductDbContext database,
        TimeProvider clock,
        ILoggerFactory loggers,
        HttpContext http,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(member);

        var subitem = await database.Subitems.SingleOrDefaultAsync(
            s => s.BusinessItemId == businessItemId && s.Id == id,
            cancellationToken
        );
        if (subitem is null)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound);
        }

        // Before the content, which was written for the version that's named.
        if (EntityVersions.Check(ifMatch, subitem.Version) is { } refusal)
        {
            return TypedResults.Problem(statusCode: refusal);
        }

        // With every other field's error, so that each shows at once.
        var unchangeable = request.UnchangeableCanonicalId(subitem);
        if (!SubitemContent.TryParse(request.ToFields(subitem), out var content, out var errors))
        {
            return FieldProblems.Of(unchangeable is null ? errors : [unchangeable, .. errors]);
        }

        if (unchangeable is not null)
        {
            return FieldProblems.Of([unchangeable]);
        }

        // Each that another subitem has, though the unique indexes are what decide, below,
        // when another save takes one first.
        var taken = await SubitemUniqueness.TakenAsync(
            database,
            businessItemId,
            content,
            exceptId: id,
            cancellationToken
        );
        if (taken.Count > 0)
        {
            return FieldProblems.Of(taken);
        }

        subitem.Update(content, WriteOf(clock.GetUtcNow(), member, http));
        try
        {
            if (await SaveAsync(database, subitem, loggers, cancellationToken) is { } takenField)
            {
                return FieldProblems.Of([SubitemUniqueness.TakenError(takenField)]);
            }
        }
        catch (DbUpdateConcurrencyException)
        {
            // Another save took the version first.
            var logger = loggers.CreateLogger(typeof(SubitemEndpoints));
            LogVersionRaceLost(logger, businessItemId, subitem.Id);
            database.ChangeTracker.Clear();
            return TypedResults.Problem(statusCode: StatusCodes.Status412PreconditionFailed);
        }

        EntityVersions.Set(http.Response, subitem.Version);
        return TypedResults.Ok(SubitemResponse.From(subitem));
    }

    // The web client finds the subitem at `…/subitems/{canonicalId}` by the `canonicalId`
    // filter, as it finds a business item.
    private static async Task<
        Results<Ok<SubitemPage>, ValidationProblem, ProblemHttpResult>
    > ListAsync(
        Guid businessItemId,
        [AsParameters] SubitemListRequest request,
        ProductDbContext database,
        CancellationToken cancellationToken
    )
    {
        // So that another team's business item isn't found, rather than having none.
        if (!await database.BusinessItems.AnyAsync(i => i.Id == businessItemId, cancellationToken))
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound);
        }

        if (!SubitemListQuery.TryParse(businessItemId, request, out var query, out var errors))
        {
            return FieldProblems.Of(errors);
        }

        var page = await KeysetPage.ReadAsync(
            query.ApplyTo(database.Subitems.AsNoTracking()),
            query.Limit,
            query.CursorAfter,
            cancellationToken
        );
        return TypedResults.Ok(
            new SubitemPage([.. page.Items.Select(SubitemResponse.From)], page.NextCursor)
        );
    }

    private static SubitemWrite WriteOf(
        DateTimeOffset now,
        CurrentMember member,
        HttpContext http
    ) => new(now, member.User.Id, DeviceLabels.FromUserAgent(http.Request.Headers.UserAgent));

    // The field that's taken, if another save took it first, in which case nothing is saved.
    private static async Task<string?> SaveAsync(
        ProductDbContext database,
        Subitem subitem,
        ILoggerFactory loggers,
        CancellationToken cancellationToken
    )
    {
        try
        {
            // In a savepoint of the operation's transaction, which a refusal rolls back
            // to, so that the transaction goes on.
            await database.SaveChangesAsync(cancellationToken);
            return null;
        }
        catch (DbUpdateException exception)
            when (SubitemUniqueness.TakenBy(exception) is { } takenField)
        {
            var logger = loggers.CreateLogger(typeof(SubitemEndpoints));
            LogValueRaceLost(logger, subitem.BusinessItemId, subitem.Id, takenField);
            database.ChangeTracker.Clear();
            return takenField;
        }
    }

    [LoggerMessage(
        EventId = 1401,
        Level = LogLevel.Debug,
        Message = "Another request took the {Field} of subitem {SubitemId} of BusinessItem {BusinessItemId} first, so this one saved nothing."
    )]
    private static partial void LogValueRaceLost(
        ILogger logger,
        Guid businessItemId,
        Guid subitemId,
        string field
    );

    [LoggerMessage(
        EventId = 1402,
        Level = LogLevel.Debug,
        Message = "Another request changed subitem {SubitemId} of BusinessItem {BusinessItemId} first, so this one changed nothing."
    )]
    private static partial void LogVersionRaceLost(
        ILogger logger,
        Guid businessItemId,
        Guid subitemId
    );
}
