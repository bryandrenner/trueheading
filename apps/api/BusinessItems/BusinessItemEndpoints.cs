using B2cStarter.Api.Access;
using B2cStarter.Database;
using B2cStarter.ServiceDefaults;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace B2cStarter.Api.BusinessItems;

/// <summary>
/// The BusinessItem operations, in the <c>public</c> document: the exemplar of a business
/// entity's. Each acts in the caller's team, so another team's item isn't found, rather
/// than forbidden, which would say that it exists. Deleting an item moves it to the trash,
/// from which it can be restored, and while it's there, it can't be changed.
/// </summary>
public static partial class BusinessItemEndpoints
{
    public const string Path = "/business-items";

    /// <summary>The <c>code</c> of each problem that's specific to BusinessItems.</summary>
    public static class Codes
    {
        /// <summary>The item is in the trash, so it can't be changed until it's restored.</summary>
        public const string InTrash = "inTrash";

        /// <summary>The item isn't in the trash, so there's nothing to restore.</summary>
        public const string NotInTrash = "notInTrash";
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
                $"{IfMatchDescription} The item keeps its canonical ID and rank in the trash, so that restoring it can't conflict, and is answered with its `deletedAt`, and its new `ETag`, which restoring it gives. An item that's in the trash already is a `409` whose `code` is `{Codes.InTrash}`."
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
                $"{IfMatchDescription} An item that isn't in the trash is a `409` whose `code` is `{Codes.NotInTrash}`."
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
                $"`canonicalId` ignores case, and `startFrom` is included, while `startBefore` isn't. The trash's items are listed only when `trashed` is `true`, and then alone. `sort` is one or more of `canonicalId`, `name`, `start`, `end`, `measure`, `rank`, `tier`, `draft`, and `deletedAt`, separated by commas, with a hyphen before one that's descending, such as `-start,name`, and is `{BusinessItemSort.Default}` when left out. A draft's empty field comes after every value, and so first when descending, as does `deletedAt` outside the trash. `limit` is {BusinessItemListQuery.DefaultLimit} when left out, and at most {BusinessItemListQuery.MaxLimit}. Give a page's `nextCursor` as `cursor`, with the same sort and filters, for the next page. No page repeats or skips an item while others are added."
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
        var taken = await TakenAsync(database, content, exceptId: null, cancellationToken);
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
            return FieldProblems.Of([TakenError(takenField)]);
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

        var taken = await TakenAsync(database, content, exceptId: id, cancellationToken);
        if (taken.Count > 0)
        {
            return FieldProblems.Of(taken);
        }

        item.Update(content, WriteOf(clock.GetUtcNow(), member, http));
        try
        {
            if (await SaveAsync(database, item, loggers, cancellationToken) is { } takenField)
            {
                return FieldProblems.Of([TakenError(takenField)]);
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
            item.Restore(write);
        }

        try
        {
            // The unique indexes cover the trash's items too, so neither move can be
            // refused by one.
            await database.SaveChangesAsync(cancellationToken);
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

        // One more than the page has, which says whether there's another.
        var found = await query
            .ApplyTo(database.BusinessItems.AsNoTracking())
            .Take(query.Limit + 1)
            .ToListAsync(cancellationToken);
        var items = found.Take(query.Limit).ToList();

        return TypedResults.Ok(
            new BusinessItemPage(
                [.. items.Select(BusinessItemResponse.From)],
                found.Count > items.Count ? query.CursorAfter(items[^1]).ToString() : null
            )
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
        catch (DbUpdateException exception) when (TakenBy(exception) is { } takenField)
        {
            var logger = loggers.CreateLogger(typeof(BusinessItemEndpoints));
            LogValueRaceLost(logger, item.TeamId, item.Id, takenField);
            database.ChangeTracker.Clear();
            return takenField;
        }
    }

    // Of what the content has, what an item other than the one with the ID has too.
    private static async Task<List<FieldError>> TakenAsync(
        ProductDbContext database,
        BusinessItemContent content,
        Guid? exceptId,
        CancellationToken cancellationToken
    )
    {
        // Only a rank that's given, since EF would compare a missing one with `IS NULL`,
        // and drafts without a rank don't collide.
        var rank = content.Rank;
        var others = await database
            .BusinessItems.AsNoTracking()
            .Where(i => i.Id != exceptId)
            .Where(i => i.CanonicalId == content.CanonicalId || (rank != null && i.Rank == rank))
            .Select(i => new
            {
                i.CanonicalId,
                i.Rank,
                i.DeletedAt,
            })
            .ToListAsync(cancellationToken);

        var taken = new List<FieldError>();
        var withCanonicalId = others.FirstOrDefault(other =>
            string.Equals(
                other.CanonicalId,
                content.CanonicalId,
                StringComparison.OrdinalIgnoreCase
            )
        );
        if (withCanonicalId is not null)
        {
            taken.Add(
                TakenError(
                    BusinessItemFields.CanonicalIdField,
                    withCanonicalId.DeletedAt is not null
                )
            );
        }

        var withRank = rank is null ? null : others.FirstOrDefault(other => other.Rank == rank);
        if (withRank is not null)
        {
            taken.Add(TakenError(BusinessItemFields.RankField, withRank.DeletedAt is not null));
        }

        return taken;
    }

    // The field whose unique index refused the save, if one did.
    private static string? TakenBy(DbUpdateException exception) =>
        exception.InnerException switch
        {
            PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: BusinessItemIndexes.TeamCanonicalId,
            } => BusinessItemFields.CanonicalIdField,
            PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: BusinessItemIndexes.TeamRank,
            } => BusinessItemFields.RankField,
            _ => null,
        };

    // When a unique index decides, it isn't known whether the item that took it is in the
    // trash, so it's as if it isn't.
    private static FieldError TakenError(string field, bool isInTrash = false) =>
        (field == BusinessItemFields.CanonicalIdField, isInTrash) switch
        {
            (true, false) => new(
                field,
                BusinessItemErrorCodes.Taken,
                "Another item in your team has this canonical ID."
            ),
            (false, false) => new(
                field,
                BusinessItemErrorCodes.Taken,
                "Another item in your team has this rank."
            ),
            (true, true) => new(
                field,
                BusinessItemErrorCodes.TakenInTrash,
                "An item in your team's trash has this canonical ID. Restore it, or choose another."
            ),
            (false, true) => new(
                field,
                BusinessItemErrorCodes.TakenInTrash,
                "An item in your team's trash has this rank. Restore it, or choose another."
            ),
        };

    private static ProblemHttpResult ConflictProblem(string code) =>
        TypedResults.Problem(
            statusCode: StatusCodes.Status409Conflict,
            title: code == Codes.InTrash
                ? "The item is in the trash. Restore it to change it."
                : "The item isn't in the trash.",
            extensions: new Dictionary<string, object?> { [ProblemCodes.ExtensionKey] = code }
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
