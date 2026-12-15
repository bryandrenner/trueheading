using B2cStarter.Api.Access;
using B2cStarter.Api.Paging;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Subitems;

/// <summary>
/// The operations on a BusinessItem's subitems, in the <c>public</c> document: the exemplar
/// of a child entity's. Each acts in the caller's team, so another team's business item, and
/// its subitems, aren't found, rather than forbidden, which would say that they exist. A
/// subitem's canonical ID and month are unique among its business item's subitems, so
/// another business item's may have them.
/// </summary>
internal static partial class SubitemEndpoints
{
    /// <summary>
    /// Under the business item's own path, by its ID, as each entity is named in the API.
    /// </summary>
    public const string Path = "/business-items/{businessItemId:guid}/subitems";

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
            .MapGet("", ListAsync)
            .WithName("listSubitems")
            .WithSummary(
                "A BusinessItem's finished subitems that the filter matches, a page at a time."
            )
            .WithDescription(
                $"`canonicalId` ignores case. `sort` is `month`, or `-month` for the latest first, and is `{SubitemSort.Default}` when left out. `limit` is {SubitemListQuery.DefaultLimit} when left out, and at most {SubitemListQuery.MaxLimit}. Give a page's `nextCursor` as `cursor`, with the same BusinessItem, sort, and filter, for the next page. No page repeats or skips a subitem while others are added."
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
            new SubitemWrite(
                now,
                member.User.Id,
                DeviceLabels.FromUserAgent(http.Request.Headers.UserAgent)
            )
        );
        database.Subitems.Add(subitem);
        try
        {
            // In a savepoint of the operation's transaction, which a refusal rolls back to,
            // so that the transaction goes on.
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
            when (SubitemUniqueness.TakenBy(exception) is { } takenField)
        {
            var logger = loggers.CreateLogger(typeof(SubitemEndpoints));
            LogValueRaceLost(logger, businessItem.Id, subitem.Id, takenField);
            database.ChangeTracker.Clear();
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
}
