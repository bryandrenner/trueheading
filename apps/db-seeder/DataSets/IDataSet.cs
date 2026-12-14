using B2cStarter.Database;
using B2cStarter.IdentityStore;

namespace B2cStarter.DbSeeder.DataSets;

/// <summary>
/// A named set of seed data, built with the domain's types, so that it obeys the
/// domain's rules, and a change to the model that breaks it fails the build. Each record
/// has a stable key, and is upserted, so that applying it again changes nothing. Add a
/// new one to <see cref="KnownDataSets"/>.
/// </summary>
internal interface IDataSet
{
    /// <summary>What <c>Seed__DataSets</c> names it by, such as <c>demo</c>.</summary>
    string Name { get; }

    /// <summary>
    /// Adds or updates its records, through the contexts, without saving them, which the
    /// caller does, in one transaction for each database.
    /// </summary>
    Task ApplyAsync(SeedTarget target, CancellationToken cancellationToken);
}

/// <summary>Where a data set writes, and what joining asks of a user now.</summary>
internal sealed record SeedTarget(
    ProductDbContext Product,
    IdentityStoreDbContext Identity,
    JoinRequirements Join
);

/// <summary>Every data set that the DB seeder can apply.</summary>
internal static class KnownDataSets
{
    public static readonly IReadOnlyList<IDataSet> All = [new DemoDataSet()];

    /// <summary>The data set with the name, if there's one.</summary>
    public static IDataSet? Find(string name) =>
        All.SingleOrDefault(dataSet =>
            string.Equals(dataSet.Name, name, StringComparison.OrdinalIgnoreCase)
        );
}
