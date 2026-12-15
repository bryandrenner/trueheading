using B2cStarter.Api.Access;
using B2cStarter.Api.Paging;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.BusinessItems;

/// <summary>
/// The BusinessItem operations, in the <c>public</c> document: the exemplar of a business
/// entity's. Each acts in the caller's team, so another team's item isn't found, rather
/// than forbidden, which would say that it exists. Deleting an item moves it to the trash,
/// from which it can be restored, and while it's there, it can't be changed, and another
/// item may take its canonical ID or rank.
/// </summary>
internal static partial class BusinessItemEndpoints
{
    public const string Path = "/business-items";

    /// <summary>The <c>code</c> of each problem that's specific to BusinessItems.</summary>
    internal static class Codes
    {
        /// <summary>The item is in the trash, so it can't be changed until it's restored.</summary>
        public const string InTrash = "inTrash";

        /// <summary>The item isn't in the trash, so there's nothing to restore.</summary>
        public const string NotInTrash = "notInTrash";

        /// <summary>
        /// Another item outside the trash has the trashed item's canonical ID or rank now, so
        /// it can't be restored as it was.
        /// </summary>
        public const string RestoreConflict = "restoreConflict";
    }

    private const string IfMatchDescription =
        "Give the item's `ETag`, such as `\"3\"`, as `If-Match`, so that it changes only the version that you read. It's a `428` without one, and a `412`, which changes nothing, once the item has a newer version.";

    public static IEndpointRouteBuilder MapBusinessItems(this IEndpointRouteBuilder endpoints)
    {
        endpoints
            .MapPost("", CreateAsync)
            .WithName("createBusinessItem")
            .WithSummary("Adds a BusinessItem to the caller's team.")
            .RequirePermission(ProductScopes.BusinessItemsWrite);
        endpoints
            .MapGet("/{id:guid}", GetAsync)
            .WithName("getBusinessItem")
            .WithSummary("A BusinessItem, by its ID.")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .RequirePermission(ProductScopes.BusinessItemsRead);
        endpoints
            .MapPut("/{id:guid}", UpdateAsync)
            .WithName("updateBusinessItem")
            .WithSummary("Replaces every field of a BusinessItem but its canonical ID.")
            .WithDescription(
                $"{IfMatchDescription} An item in the trash can't be changed, which is a `409` whose `code` is `{Codes.InTrash}`."
            )
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status412PreconditionFailed)
            .ProducesProblem(StatusCodes.Status428PreconditionRequired)
            .RequirePermission(ProductScopes.BusinessItemsWrite);
        endpoints
            .MapDelete("/{id:guid}", DeleteAsync)
            .WithName("deleteBusinessItem")
            .WithSummary("Moves a BusinessItem to the trash, from which it can be restored.")
            .WithDescription(
                $"{IfMatchDescription} The item is answered with its `deletedAt`, and its new `ETag`, which restoring it gives. In the trash, its canonical ID and rank are free for another item to take, which refuses restoring it. An item that's in the trash already is a `409` whose `code` is `{Codes.InTrash}`."
            )
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status412PreconditionFailed)
            .ProducesProblem(StatusCodes.Status428PreconditionRequired)
            .RequirePermission(ProductScopes.BusinessItemsWrite);
        endpoints
            .MapPost("/{id:guid}/restore", RestoreAsync)
            .WithName("restoreBusinessItem")
            .WithSummary("Brings a BusinessItem back from the trash, as it was.")
            .WithDescription(
                $"{IfMatchDescription} An item that isn't in the trash is a `409` whose `code` is `{Codes.NotInTrash}`. One whose canonical ID or rank another item outside the trash has now is a `409` whose `code` is `{Codes.RestoreConflict}`, which names each in `errors`, with the code `{BusinessItemErrorCodes.Taken}` in `errorCodes`, and changes nothing."
            )
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status412PreconditionFailed)
            .ProducesProblem(StatusCodes.Status428PreconditionRequired)
            .RequirePermission(ProductScopes.BusinessItemsWrite);
        endpoints
            .MapGet("", ListAsync)
            .WithName("listBusinessItems")
            .WithSummary("The team's BusinessItems that every filter matches, a page at a time.")
            .WithDescription(
                $"`canonicalId` ignores case, and `startFrom` is included, while `startBefore` isn't. The trash's items are listed only when `trashed` is `true`, and then alone. Outside the trash, drafts are listed only when `draft` is `true`, and then alone, while the trash lists both, unless `draft` is given. `sort` is one or more of `canonicalId`, `name`, `start`, `end`, `measure`, `rank`, `tier`, `updatedAt`, and `deletedAt`, separated by commas, with a hyphen before one that's descending, such as `-start,name`, and is `{BusinessItemSort.Default}` when left out. A draft's empty field comes after every value, and so first when descending, as does `deletedAt` outside the trash. `limit` is {BusinessItemListQuery.DefaultLimit} when left out, and at most {BusinessItemListQuery.MaxLimit}. Give a page's `nextCursor` as `cursor`, with the same sort and filters, for the next page. No page repeats or skips an item while others are added."
            )
            .RequirePermission(ProductScopes.BusinessItemsRead);

        return endpoints;
    }

    private static async Task<
        Results<Created<BusinessItemResponse>, ValidationProblem>
    > CreateAsync(
        BusinessItemRequest request,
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

        if (!BusinessItemContent.TryParse(request.ToFields(), out var content, out var errors))
        {
            return FieldProblems.Of(errors);
        }

        // Each that's taken, together, though the unique indexes are what decide, below,
        // when another save takes one first.
        var taken = await BusinessItemUniqueness.TakenAsync(
            database,
            content.CanonicalId,
            content.Rank,
            exceptId: null,
            cancellationToken
        );
        if (taken.Count > 0)
        {
            return FieldProblems.Of(taken);
        }

        var now = clock.GetUtcNow();
        var item = BusinessItem.Create(
            Guid.CreateVersion7(now),
            member.Membership.TeamId,
            content,
            WriteOf(now, member, http)
        );
        database.BusinessItems.Add(item);
        if (await SaveAsync(database, item, loggers, cancellationToken) is { } takenField)
        {
            return FieldProblems.Of([BusinessItemUniqueness.TakenError(takenField)]);
        }

        EntityVersions.Set(http.Response, item.Version);
        return TypedResults.Created($"{Path}/{item.Id}", BusinessItemResponse.From(item));
    }

    private static async Task<Results<Ok<BusinessItemResponse>, ProblemHttpResult>> GetAsync(
        Guid id,
        ProductDbContext database,
        HttpContext http,
        CancellationToken cancellationToken
    )
    {
        var item = await database
            .BusinessItems.AsNoTracking()
            .SingleOrDefaultAsync(i => i.Id == id, cancellationToken);
        if (item is null)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound);
        }

        EntityVersions.Set(http.Response, item.Version);
        return TypedResults.Ok(BusinessItemResponse.From(item));
    }

    private static async Task<
        Results<Ok<BusinessItemResponse>, ValidationProblem, ProblemHttpResult>
    > UpdateAsync(
        Guid id,
        [FromHeader(Name = "If-Match")] string? ifMatch,
        BusinessItemUpdateRequest request,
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

        var item = await database.BusinessItems.SingleOrDefaultAsync(
            i => i.Id == id,
            cancellationToken
        );
        if (item is null)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound);
        }

        // Before the version, since no version of it can be changed there.
        if (item.IsInTrash)
        {
            return ConflictProblem(Codes.InTrash);
        }

        // Before the content, which was written for the version that's named.
        if (EntityVersions.Check(ifMatch, item.Version) is { } refusal)
        {
            return TypedResults.Problem(statusCode: refusal);
        }

        if (
            !BusinessItemContent.TryParse(
                request.ToFields(item.CanonicalId),
                out var content,
                out var errors
            )
        )
        {
            return FieldProblems.Of(errors);
        }

        var taken = await BusinessItemUniqueness.TakenAsync(
            database,
            content.CanonicalId,
            content.Rank,
            exceptId: id,
            cancellationToken
        );
        if (taken.Count > 0)
        {
            return FieldProblems.Of(taken);
        }

        item.Update(content, WriteOf(clock.GetUtcNow(), member, http));
        try
        {
            if (await SaveAsync(database, item, loggers, cancellationToken) is { } takenField)
            {
                return FieldProblems.Of([BusinessItemUniqueness.TakenError(takenField)]);
            }
        }
        catch (DbUpdateConcurrencyException)
        {
            // Another save took the version first.
            var logger = loggers.CreateLogger(typeof(BusinessItemEndpoints));
            LogVersionRaceLost(logger, item.Id);
            database.ChangeTracker.Clear();
            return TypedResults.Problem(statusCode: StatusCodes.Status412PreconditionFailed);
        }

        EntityVersions.Set(http.Response, item.Version);
        return TypedResults.Ok(BusinessItemResponse.From(item));
    }

    private static Task<Results<Ok<BusinessItemResponse>, ProblemHttpResult>> DeleteAsync(
        Guid id,
        [FromHeader(Name = "If-Match")] string? ifMatch,
        CurrentMember member,
        ProductDbContext database,
        TimeProvider clock,
        ILoggerFactory loggers,
        HttpContext http,
        CancellationToken cancellationToken
    ) =>
        MoveAsync(
            id,
            ifMatch,
            toTrash: true,
            WriteOf(clock.GetUtcNow(), member, http),
            database,
            loggers,
            http,
            cancellationToken
        );

    private static Task<Results<Ok<BusinessItemResponse>, ProblemHttpResult>> RestoreAsync(
        Guid id,
        [FromHeader(Name = "If-Match")] string? ifMatch,
        CurrentMember member,
        ProductDbContext database,
        TimeProvider clock,
        ILoggerFactory loggers,
        HttpContext http,
        CancellationToken cancellationToken
    ) =>
        MoveAsync(
            id,
            ifMatch,
            toTrash: false,
            WriteOf(clock.GetUtcNow(), member, http),
            database,
            loggers,
            http,
            cancellationToken
        );

    // Moves the item to the trash, or back, as the version that's named.
    private static async Task<Results<Ok<BusinessItemResponse>, ProblemHttpResult>> MoveAsync(
        Guid id,
        string? ifMatch,
        bool toTrash,
        BusinessItemWrite write,
        ProductDbContext database,
        ILoggerFactory loggers,
        HttpContext http,
        CancellationToken cancellationToken
    )
    {
        var item = await database.BusinessItems.SingleOrDefaultAsync(
            i => i.Id == id,
            cancellationToken
        );
        if (item is null)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound);
        }

        // Before the version, since it's already where it's going, whichever version it is.
        if (item.IsInTrash == toTrash)
        {
            return ConflictProblem(toTrash ? Codes.InTrash : Codes.NotInTrash);
        }

        if (EntityVersions.Check(ifMatch, item.Version) is { } refusal)
        {
            return TypedResults.Problem(statusCode: refusal);
        }

        if (toTrash)
        {
            item.Trash(write);
        }
        else
        {
            // Each that's taken, together, though the unique indexes are what decide,
            // below, when another save takes one first.
            var taken = await BusinessItemUniqueness.TakenAsync(
                database,
                item.CanonicalId,
                item.Rank,
                exceptId: item.Id,
                cancellationToken
            );
            if (taken.Count > 0)
            {
                return RestoreConflictProblem(taken);
            }

            item.Restore(write);
        }

        try
        {
            // Only restoring can be refused by a unique index, since the trash is outside
            // them.
            if (await SaveAsync(database, item, loggers, cancellationToken) is { } takenField)
            {
                return RestoreConflictProblem([BusinessItemUniqueness.TakenError(takenField)]);
            }
        }
        catch (DbUpdateConcurrencyException)
        {
            // Another save took the version first.
            var logger = loggers.CreateLogger(typeof(BusinessItemEndpoints));
            LogVersionRaceLost(logger, item.Id);
            database.ChangeTracker.Clear();
            return TypedResults.Problem(statusCode: StatusCodes.Status412PreconditionFailed);
        }

        EntityVersions.Set(http.Response, item.Version);
        return TypedResults.Ok(BusinessItemResponse.From(item));
    }

    // The web client finds the item at `/business-items/{canonicalId}` by its `canonicalId` filter.
    private static async Task<Results<Ok<BusinessItemPage>, ValidationProblem>> ListAsync(
        [AsParameters] BusinessItemListRequest request,
        ProductDbContext database,
        CancellationToken cancellationToken
    )
    {
        if (!BusinessItemListQuery.TryParse(request, out var query, out var errors))
        {
            return FieldProblems.Of(errors);
        }

        var page = await KeysetPage.ReadAsync(
            query.ApplyTo(database.BusinessItems.AsNoTracking()),
            query.Limit,
            query.CursorAfter,
            cancellationToken
        );

        return TypedResults.Ok(
            new BusinessItemPage([.. page.Items.Select(BusinessItemResponse.From)], page.NextCursor)
        );
    }

    private static BusinessItemWrite WriteOf(
        DateTimeOffset now,
        CurrentMember member,
        HttpContext http
    ) => new(now, member.User.Id, DeviceLabels.FromUserAgent(http.Request.Headers.UserAgent));

    // The field that's taken, if another save took it first, in which case nothing is saved.
    private static async Task<string?> SaveAsync(
        ProductDbContext database,
        BusinessItem item,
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
            when (BusinessItemUniqueness.TakenBy(exception) is { } takenField)
        {
            var logger = loggers.CreateLogger(typeof(BusinessItemEndpoints));
            LogValueRaceLost(logger, item.TeamId, item.Id, takenField);
            database.ChangeTracker.Clear();
            return takenField;
        }
    }

    private static ProblemHttpResult ConflictProblem(string code) =>
        CodedProblems.Of(
            StatusCodes.Status409Conflict,
            code,
            code == Codes.InTrash
                ? "The item is in the trash. Restore it to change it."
                : "The item isn't in the trash."
        );

    private static ProblemHttpResult RestoreConflictProblem(IEnumerable<FieldError> taken) =>
        FieldProblems.Coded(
            StatusCodes.Status409Conflict,
            Codes.RestoreConflict,
            "Another item has this one's canonical ID or rank, so it can't be restored as it was.",
            taken
        );

    [LoggerMessage(
        EventId = 1301,
        Level = LogLevel.Debug,
        Message = "Another request changed BusinessItem {BusinessItemId} first, so this one changed nothing."
    )]
    private static partial void LogVersionRaceLost(ILogger logger, Guid businessItemId);

    [LoggerMessage(
        EventId = 1302,
        Level = LogLevel.Debug,
        Message = "Another request in team {TeamId} took BusinessItem {BusinessItemId}'s {Field} first, so this one saved nothing."
    )]
    private static partial void LogValueRaceLost(
        ILogger logger,
        Guid teamId,
        Guid businessItemId,
        string field
    );
}
