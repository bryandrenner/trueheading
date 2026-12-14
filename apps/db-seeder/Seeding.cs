using B2cStarter.DbSeeder.DataSets;

namespace B2cStarter.DbSeeder;

/// <summary>Applies data sets to the product's and the identity host's databases.</summary>
internal static class Seeding
{
    /// <summary>
    /// Applies each data set, in order, in one transaction for each database, which
    /// commit together, unless one fails. If the second commit fails, the first stays,
    /// and seeding again completes it.
    /// </summary>
    public static async Task ApplyAsync(
        IEnumerable<IDataSet> dataSets,
        SeedTarget target,
        CancellationToken cancellationToken
    )
    {
        ArgumentNullException.ThrowIfNull(dataSets);
        ArgumentNullException.ThrowIfNull(target);

        await using var identityTransaction = await target.Identity.Database.BeginTransactionAsync(
            cancellationToken
        );
        await using var productTransaction = await target.Product.Database.BeginTransactionAsync(
            cancellationToken
        );

        foreach (var dataSet in dataSets)
        {
            await dataSet.ApplyAsync(target, cancellationToken);
        }

        await target.Identity.SaveChangesAsync(cancellationToken);
        await target.Product.SaveChangesAsync(cancellationToken);
        await identityTransaction.CommitAsync(cancellationToken);
        await productTransaction.CommitAsync(cancellationToken);
    }
}
