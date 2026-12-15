using System.Diagnostics.CodeAnalysis;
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
/// finished subitems outside the trash, so another business item's may have them, and a
/// draft may take any. A draft's canonical ID can change until it's finished. Deleting a
/// subitem moves it to its business item's subitem trash, from which it can be restored,
/// and while it's there, it can't be changed, and another subitem may take its canonical ID
/// or month. While the business item is in the trash, its subitems are kept as they are, and
/// listed, but none can be added, changed, trashed, or restored.
/// </summary>
internal static partial class SubitemEndpoints
{
    /// <summary>
    /// Under the business item's own path, by its ID, as each entity is named in the API.
    /// </summary>
    public const string Path = "/business-items/{businessItemId:guid}/subitems";

    /// <summary>
    /// The <c>code</c> of each problem that's specific to subitems, each as a BusinessItem's
    /// is, so that a client words both alike.
    /// </summary>
    internal static class Codes
    {
        /// <summary>The subitem is in the trash, so it can't be changed until it's restored.</summary>
        public const string InTrash = "inTrash";

        /// <summary>
        /// The subitem's business item is in the trash, so none of its subitems can be added,
        /// changed, trashed, or restored until it's restored. Not <see cref="InTrash"/>, so
        /// that a client words each.
        /// </summary>
        public const string BusinessItemInTrash = "businessItemInTrash";

        /// <summary>The subitem isn't in the trash, so there's nothing to restore.</summary>
        public const string NotInTrash = "notInTrash";

        /// <summary>
        /// Another finished subitem of its business item outside the trash has the trashed
        /// finished subitem's canonical ID or month now, so it can't be restored as it was.
        /// </summary>
        public const string RestoreConflict = "restoreConflict";
    }

    private const string BusinessItemInTrashDescription =
        $"While its business item is in the trash, it's a `409` whose `code` is `{Codes.BusinessItemInTrash}`, and changes nothing.";

    private const string IfMatchDescription =
        "Give the subitem's `ETag`, such as `\"3\"`, as `If-Match`, so that it changes only the version that you read. It's a `428` without one, and a `412`, which changes nothing, once the subitem has a newer version.";

    public static IEndpointRouteBuilder MapSubitems(this IEndpointRouteBuilder endpoints)
    {
        endpoints
            .MapPost("", CreateAsync)
            .WithName("createSubitem")
            .WithSummary("Adds a subitem to a BusinessItem.")
            .WithDescription(BusinessItemInTrashDescription)
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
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
                $"{IfMatchDescription} A subitem that's a draft before the update takes its `canonicalId`, which may finish it. A finished subitem's can't be changed, so it's kept when it's left out, and is an error whose code is `{SubitemErrorCodes.Unchangeable}` when it's another. A subitem in the trash can't be changed, which is a `409` whose `code` is `{Codes.InTrash}`. {BusinessItemInTrashDescription}"
            )
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status412PreconditionFailed)
            .ProducesProblem(StatusCodes.Status428PreconditionRequired)
            .RequirePermission(ProductScopes.SubitemsWrite);
        endpoints
            .MapDelete("/{id:guid}", DeleteAsync)
            .WithName("deleteSubitem")
            .WithSummary(
                "Moves a subitem of a BusinessItem to its subitem trash, from which it can be restored."
            )
            .WithDescription(
                $"{IfMatchDescription} The subitem is answered with its `deletedAt`, and its new `ETag`, which restoring it gives. In the trash, its canonical ID and month are free for another subitem of its business item to take, which refuses restoring it, unless it's a draft. A subitem that's in the trash already is a `409` whose `code` is `{Codes.InTrash}`. {BusinessItemInTrashDescription}"
            )
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status412PreconditionFailed)
            .ProducesProblem(StatusCodes.Status428PreconditionRequired)
            .RequirePermission(ProductScopes.SubitemsWrite);
        endpoints
            .MapPost("/{id:guid}/restore", RestoreAsync)
            .WithName("restoreSubitem")
            .WithSummary(
                "Brings a subitem of a BusinessItem back from the trash, as it was, or as a draft."
            )
            .WithDescription(
                $"{IfMatchDescription} A subitem that isn't in the trash is a `409` whose `code` is `{Codes.NotInTrash}`. A finished subitem whose canonical ID or month another finished subitem of its business item outside the trash has now is a `409` whose `code` is `{Codes.RestoreConflict}`, which names each in `errors`, with the code `{SubitemErrorCodes.Taken}` in `errorCodes`, and changes nothing. With `asDraft` as `true`, the subitem comes back as a draft, with its values, whichever another subitem has, to be fixed before it's finished. A draft, which holds nothing unique, always comes back. {BusinessItemInTrashDescription}"
            )
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict)
            .ProducesProblem(StatusCodes.Status412PreconditionFailed)
            .ProducesProblem(StatusCodes.Status428PreconditionRequired)
            .RequirePermission(ProductScopes.SubitemsWrite);
        endpoints
            .MapGet("", ListAsync)
            .WithName("listSubitems")
            .WithSummary(
                "A BusinessItem's finished subitems, its drafts, or its trash, that every filter matches, a page at a time."
            )
            .WithDescription(
                $"`canonicalId` ignores case. The trash's subitems are listed only when `trashed` is `true`, and then alone. Outside the trash, drafts are listed only when `draft` is `true`, and then alone, while the trash lists both, unless `draft` is given. `sort` is `month`, `{SubitemSort.UpdatedAtName}`, or `{SubitemSort.DeletedAtName}`, with a hyphen before it for the latest first, such as `-month`, and is `{SubitemSort.Default}` when left out. A draft's empty month comes after every month, and so first when descending, as does `{SubitemSort.DeletedAtName}` outside the trash. `limit` is {SubitemListQuery.DefaultLimit} when left out, and at most {SubitemListQuery.MaxLimit}. Give a page's `nextCursor` as `cursor`, with the same BusinessItem, sort, and filters, for the next page. No page repeats or skips a subitem while others are added."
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

        var businessItem = await LockBusinessItemAsync(database, businessItemId, cancellationToken);
        if (IsRefusedUnder(businessItem, out var refusal))
        {
            return refusal;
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
            content.CanonicalId,
            content.Month,
            content.IsDraft,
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

        var businessItem = await LockBusinessItemAsync(database, businessItemId, cancellationToken);
        if (IsRefusedUnder(businessItem, out var refusal))
        {
            return refusal;
        }

        var subitem = await database.Subitems.SingleOrDefaultAsync(
            s => s.BusinessItemId == businessItemId && s.Id == id,
            cancellationToken
        );
        if (subitem is null)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound);
        }

        // Before the version, since no version of it can be changed there.
        if (subitem.IsInTrash)
        {
            return ConflictProblem(Codes.InTrash);
        }

        // Before the content, which was written for the version that's named.
        if (EntityVersions.Check(ifMatch, subitem.Version) is { } versionRefusal)
        {
            return TypedResults.Problem(statusCode: versionRefusal);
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
            content.CanonicalId,
            content.Month,
            content.IsDraft,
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

    private static Task<Results<Ok<SubitemResponse>, ProblemHttpResult>> DeleteAsync(
        Guid businessItemId,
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
            businessItemId,
            id,
            ifMatch,
            Move.Trash,
            WriteOf(clock.GetUtcNow(), member, http),
            database,
            loggers,
            http,
            cancellationToken
        );

    private static Task<Results<Ok<SubitemResponse>, ProblemHttpResult>> RestoreAsync(
        Guid businessItemId,
        Guid id,
        [FromHeader(Name = "If-Match")] string? ifMatch,
        [FromQuery] bool? asDraft,
        CurrentMember member,
        ProductDbContext database,
        TimeProvider clock,
        ILoggerFactory loggers,
        HttpContext http,
        CancellationToken cancellationToken
    ) =>
        MoveAsync(
            businessItemId,
            id,
            ifMatch,
            asDraft == true ? Move.RestoreAsDraft : Move.Restore,
            WriteOf(clock.GetUtcNow(), member, http),
            database,
            loggers,
            http,
            cancellationToken
        );

    // Where a subitem moves, to the trash, or back from it, as it was, or as a draft.
    private enum Move
    {
        Trash,
        Restore,
        RestoreAsDraft,
    }

    // Moves the subitem to the trash, or back, as the version that's named.
    private static async Task<Results<Ok<SubitemResponse>, ProblemHttpResult>> MoveAsync(
        Guid businessItemId,
        Guid id,
        string? ifMatch,
        Move move,
        SubitemWrite write,
        ProductDbContext database,
        ILoggerFactory loggers,
        HttpContext http,
        CancellationToken cancellationToken
    )
    {
        var businessItem = await LockBusinessItemAsync(database, businessItemId, cancellationToken);
        if (IsRefusedUnder(businessItem, out var refusal))
        {
            return refusal;
        }

        var subitem = await database.Subitems.SingleOrDefaultAsync(
            s => s.BusinessItemId == businessItemId && s.Id == id,
            cancellationToken
        );
        if (subitem is null)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound);
        }

        // Before the version, since it's already where it's going, whichever version it is.
        var toTrash = move == Move.Trash;
        if (subitem.IsInTrash == toTrash)
        {
            return ConflictProblem(toTrash ? Codes.InTrash : Codes.NotInTrash);
        }

        if (EntityVersions.Check(ifMatch, subitem.Version) is { } versionRefusal)
        {
            return TypedResults.Problem(statusCode: versionRefusal);
        }

        switch (move)
        {
            case Move.Trash:
                subitem.Trash(write);
                break;
            case Move.RestoreAsDraft:
                // Whichever values another subitem has, since a draft holds nothing unique.
                subitem.RestoreAsDraft(write);
                break;
            case Move.Restore:
                // Each that's taken, together, though the unique indexes are what decide,
                // below, when another save takes one first. None, for a draft.
                var taken = await SubitemUniqueness.TakenAsync(
                    database,
                    businessItemId,
                    subitem.CanonicalId,
                    subitem.Month,
                    subitem.IsDraft,
                    exceptId: subitem.Id,
                    cancellationToken
                );
                if (taken.Count > 0)
                {
                    return RestoreConflictProblem(taken);
                }

                subitem.Restore(write);
                break;
            default:
                throw new ArgumentOutOfRangeException(nameof(move), move, "An unknown move.");
        }

        try
        {
            // Only restoring a finished subitem can be refused by a unique index, since
            // drafts and the trash are outside them.
            if (await SaveAsync(database, subitem, loggers, cancellationToken) is { } takenField)
            {
                return RestoreConflictProblem([SubitemUniqueness.TakenError(takenField)]);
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

    // The business item, read with a lock on its row, which holds until the operation's
    // transaction ends, so that trashing it at the same time waits for this write, or this
    // write for it, rather than slipping between the check that it's outside the trash and
    // the write. `FOR SHARE`, rather than `FOR UPDATE`, so that writes of its subitems don't
    // wait for each other. Its team filter, and row-level security, still apply, so another
    // team's business item isn't found.
    private static Task<BusinessItem?> LockBusinessItemAsync(
        ProductDbContext database,
        Guid businessItemId,
        CancellationToken cancellationToken
    ) =>
        database
            .BusinessItems.FromSql(
                $"SELECT * FROM business_items WHERE id = {businessItemId} FOR SHARE"
            )
            .AsNoTracking()
            .SingleOrDefaultAsync(cancellationToken);

    // Whether a write under the business item is refused, since it isn't found, or it's in
    // the trash, before anything about the write itself.
    private static bool IsRefusedUnder(
        [NotNullWhen(false)] BusinessItem? businessItem,
        [NotNullWhen(true)] out ProblemHttpResult? refusal
    )
    {
        refusal = businessItem switch
        {
            null => TypedResults.Problem(statusCode: StatusCodes.Status404NotFound),
            { IsInTrash: true } => CodedProblems.Of(
                StatusCodes.Status409Conflict,
                Codes.BusinessItemInTrash,
                "The subitem's business item is in the trash. Restore it to change its subitems."
            ),
            _ => null,
        };
        return refusal is not null;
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

    private static ProblemHttpResult ConflictProblem(string code) =>
        CodedProblems.Of(
            StatusCodes.Status409Conflict,
            code,
            code == Codes.InTrash
                ? "The subitem is in the trash. Restore it to change it."
                : "The subitem isn't in the trash."
        );

    private static ProblemHttpResult RestoreConflictProblem(IEnumerable<FieldError> taken) =>
        FieldProblems.Coded(
            StatusCodes.Status409Conflict,
            Codes.RestoreConflict,
            "Another subitem of this business item has this one's canonical ID or month, so it can't be restored as it was.",
            taken
        );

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
