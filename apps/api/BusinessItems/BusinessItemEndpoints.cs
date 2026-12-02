using B2cStarter.Api.Access;
using B2cStarter.Database;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace B2cStarter.Api.BusinessItems;

/// <summary>
/// The BusinessItem operations, in the <c>public</c> document: the exemplar of a business
/// entity's. Each acts in the caller's team, so another team's item isn't found, rather
/// than forbidden, which would say that it exists.
/// </summary>
public static class BusinessItemEndpoints
{
    public const string Path = "/business-items";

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
            .MapGet("", ListAsync)
            .WithName("listBusinessItems")
            .WithSummary("The team's BusinessItems that every filter matches, a page at a time.")
            .WithDescription(
                $"`canonicalId` ignores case, and `startFrom` is included, while `startBefore` isn't. `sort` is one or more of `canonicalId`, `name`, `start`, `end`, `measure`, `rank`, `tier`, and `draft`, separated by commas, with a hyphen before one that's descending, such as `-start,name`, and is `{BusinessItemSort.Default}` when left out. A draft's empty field comes after every value, and so first when descending. `limit` is {BusinessItemListQuery.DefaultLimit} when left out, and at most {BusinessItemListQuery.MaxLimit}. Give a page's `nextCursor` as `cursor`, with the same sort and filters, for the next page. No page repeats or skips an item while others are added."
            )
            .RequirePermission(ProductScopes.BusinessItemsRead);

        return endpoints;
    }

    private static async Task<Results<Created<BusinessItem>, ValidationProblem>> CreateAsync(
        BusinessItemRequest request,
        CurrentMember member,
        ProductDbContext database,
        TimeProvider clock,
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
        var taken = await TakenAsync(database, content, cancellationToken);
        if (taken.Count > 0)
        {
            return FieldProblems.Of(taken);
        }

        var now = clock.GetUtcNow();
        var item = Database.BusinessItem.Create(
            Guid.CreateVersion7(now),
            member.Membership.TeamId,
            content,
            new BusinessItemWrite(
                now,
                member.User.Id,
                DeviceLabels.FromUserAgent(http.Request.Headers.UserAgent)
            )
        );
        database.BusinessItems.Add(item);
        try
        {
            // In a savepoint of the operation's transaction, which a refusal rolls back
            // to, so that the transaction goes on.
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception) when (TakenBy(exception) is { } takenField)
        {
            database.ChangeTracker.Clear();
            return FieldProblems.Of([TakenError(takenField)]);
        }

        return TypedResults.Created($"{Path}/{item.Id}", BusinessItem.From(item));
    }

    private static async Task<Results<Ok<BusinessItem>, ProblemHttpResult>> GetAsync(
        Guid id,
        ProductDbContext database,
        CancellationToken cancellationToken
    )
    {
        var item = await database
            .BusinessItems.AsNoTracking()
            .SingleOrDefaultAsync(i => i.Id == id, cancellationToken);

        return item is null
            ? TypedResults.Problem(statusCode: StatusCodes.Status404NotFound)
            : TypedResults.Ok(BusinessItem.From(item));
    }

    // The web client finds the item at `/items/{canonicalId}` by its `canonicalId` filter.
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
                [.. items.Select(BusinessItem.From)],
                found.Count > items.Count ? query.CursorAfter(items[^1]).ToString() : null
            )
        );
    }

    private static async Task<List<FieldError>> TakenAsync(
        ProductDbContext database,
        BusinessItemContent content,
        CancellationToken cancellationToken
    )
    {
        // Only a rank that's given, since EF would compare a missing one with `IS NULL`,
        // and drafts without a rank don't collide.
        var rank = content.Rank;
        var others = await database
            .BusinessItems.AsNoTracking()
            .Where(i => i.CanonicalId == content.CanonicalId || (rank != null && i.Rank == rank))
            .Select(i => new { i.CanonicalId, i.Rank })
            .ToListAsync(cancellationToken);

        var taken = new List<FieldError>();
        if (
            others.Any(other =>
                string.Equals(
                    other.CanonicalId,
                    content.CanonicalId,
                    StringComparison.OrdinalIgnoreCase
                )
            )
        )
        {
            taken.Add(TakenError(BusinessItemFields.CanonicalIdField));
        }

        if (rank is not null && others.Any(other => other.Rank == rank))
        {
            taken.Add(TakenError(BusinessItemFields.RankField));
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

    private static FieldError TakenError(string field) =>
        new(
            field,
            BusinessItemErrorCodes.Taken,
            field == BusinessItemFields.CanonicalIdField
                ? "Another item in your team has this canonical ID."
                : "Another item in your team has this rank."
        );
}
