using Microsoft.EntityFrameworkCore;

namespace B2cStarter.Api.Paging;

/// <summary>A page of a list, and where the next one goes on from.</summary>
/// <param name="Items">The page's entities, in the list's order.</param>
/// <param name="NextCursor">The next page's cursor, unless this is the last page.</param>
internal sealed record KeysetPage<TEntity>(IReadOnlyList<TEntity> Items, string? NextCursor);

/// <summary>Reads a list a page at a time.</summary>
internal static class KeysetPage
{
    /// <summary>The first page of what's left of the list.</summary>
    /// <param name="entities">What's left of the list, in order, after any cursor.</param>
    /// <param name="limit">The most entities that the page has.</param>
    /// <param name="cursorAfter">The cursor of the page after the one that ends with an entity.</param>
    /// <param name="cancellationToken">Cancels the query.</param>
    public static async Task<KeysetPage<TEntity>> ReadAsync<TEntity>(
        IQueryable<TEntity> entities,
        int limit,
        Func<TEntity, KeysetCursor> cursorAfter,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(cursorAfter);

        // One more than the page has, which says whether there's another.
        var found = await entities.Take(limit + 1).ToListAsync(cancellationToken);
        var items = found.Take(limit).ToList();

        return new KeysetPage<TEntity>(
            items,
            found.Count > items.Count ? cursorAfter(items[^1]).ToString() : null
        );
    }
}
