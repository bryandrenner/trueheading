using B2cStarter.Database;
using B2cStarter.DbSeeder.DataSets;
using B2cStarter.IdentityStore;
using Microsoft.Extensions.Options;

namespace B2cStarter.DbSeeder;

/// <summary>
/// Applies the data sets that <see cref="SeedOptions"/> names, then returns the process's
/// exit code, which is what the hosts that wait for this locally wait for.
/// </summary>
internal static partial class DatabaseSeeding
{
    private const int Succeeded = 0;
    private const int Failed = 1;

    public static async Task<int> RunAsync(IHost host)
    {
        var logger = host
            .Services.GetRequiredService<ILoggerFactory>()
            .CreateLogger(typeof(DatabaseSeeding));
        var stopping = host
            .Services.GetRequiredService<IHostApplicationLifetime>()
            .ApplicationStopping;

        try
        {
            // Starting the host validates its options, and starts its telemetry.
            await host.StartAsync(stopping);

            var names = host.Services.GetRequiredService<IOptions<SeedOptions>>().Value.DataSets;
            var dataSets = new List<IDataSet>();
            foreach (var name in names)
            {
                var dataSet = KnownDataSets.Find(name);
                if (dataSet is null)
                {
                    var known = string.Join(", ", KnownDataSets.All.Select(set => set.Name));
                    LogUnknownDataSet(logger, name, known);
                    return Failed;
                }

                dataSets.Add(dataSet);
            }

            await using var scope = host.Services.CreateAsyncScope();
            var services = scope.ServiceProvider;
            await Seeding.ApplyAsync(
                dataSets,
                new SeedTarget(
                    services.GetRequiredService<ProductDbContext>(),
                    services.GetRequiredService<IdentityStoreDbContext>(),
                    services.GetRequiredService<IOptions<JoinRequirements>>().Value
                ),
                stopping
            );
            var applied = string.Join(", ", dataSets.Select(dataSet => dataSet.Name));
            LogSeeded(logger, applied);

            await host.StopAsync(CancellationToken.None);
            return Succeeded;
        }
        catch (Exception exception)
        {
            LogSeedingFailed(logger, exception);
            return Failed;
        }
    }

    [LoggerMessage(
        EventId = 5001,
        Level = LogLevel.Information,
        Message = "Applied the data sets: {DataSets}."
    )]
    private static partial void LogSeeded(ILogger logger, string dataSets);

    [LoggerMessage(
        EventId = 5002,
        Level = LogLevel.Critical,
        Message = "The databases couldn't be seeded."
    )]
    private static partial void LogSeedingFailed(ILogger logger, Exception exception);

    [LoggerMessage(
        EventId = 5003,
        Level = LogLevel.Critical,
        Message = "There's no data set named {Name}. The data sets are: {Known}."
    )]
    private static partial void LogUnknownDataSet(ILogger logger, string name, string known);
}
