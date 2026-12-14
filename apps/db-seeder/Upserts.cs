using System.Linq.Expressions;
using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;

namespace B2cStarter.DbSeeder;

/// <summary>
/// Writes a seeded record whether or not it's there already, found by its stable key, so
/// that applying a data set again duplicates nothing.
/// </summary>
internal static class Upserts
{
    /// <summary>
    /// Adds the record, or brings the stored one up to date with it. EF Core writes only
    /// the values that differ, so a record that's already up to date isn't written.
    /// </summary>
    public static async Task UpsertAsync<TEntity>(
        this DbContext context,
        TEntity seeded,
        Expression<Func<TEntity, bool>> isSeeded,
        CancellationToken cancellationToken
    )
        where TEntity : class
    {
        var stored = await FindAsync(context, isSeeded, cancellationToken);
        if (stored is null)
        {
            context.Add(seeded);
        }
        else
        {
            context.Entry(stored).CurrentValues.SetValues(seeded);
        }
    }

    /// <summary>
    /// Adds the record unless one is stored already, for a record whose every value but
    /// its ID is its key, such as an acceptance of a version.
    /// </summary>
    public static async Task AddIfMissingAsync<TEntity>(
        this DbContext context,
        TEntity seeded,
        Expression<Func<TEntity, bool>> isSeeded,
        CancellationToken cancellationToken
    )
        where TEntity : class
    {
        if (await FindAsync(context, isSeeded, cancellationToken) is null)
        {
            context.Add(seeded);
        }
    }

    // The team filter is off, since the seeds span every team, rather than acting in one.
    // An entity without that filter, such as an identity, isn't affected.
    private static Task<TEntity?> FindAsync<TEntity>(
        DbContext context,
        Expression<Func<TEntity, bool>> isSeeded,
        CancellationToken cancellationToken
    )
        where TEntity : class =>
        context
            .Set<TEntity>()
            .IgnoreQueryFilters([Tenancy.TeamFilter])
            .SingleOrDefaultAsync(isSeeded, cancellationToken);
}
