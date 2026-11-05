using B2cStarter.Database;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace B2cStarter.DbMigrator;

/// <summary>
/// Applies the migrations that the database lacks, and brings the API's role up to
/// date, then returns the process's exit code, which is what stops a rollout, or the hosts that wait for this locally.
/// </summary>
internal static partial class DatabaseMigration
{
    private const int Succeeded = 0;
    private const int Failed = 1;

    public static async Task<int> RunAsync(IHost host)
    {
        var logger = host
            .Services.GetRequiredService<ILoggerFactory>()
            .CreateLogger(typeof(DatabaseMigration));
        var stopping = host
            .Services.GetRequiredService<IHostApplicationLifetime>()
            .ApplicationStopping;

        try
        {
            // Starting the host validates its options, and starts its telemetry.
            await host.StartAsync(stopping);

            await using var scope = host.Services.CreateAsyncScope();
            var context = scope.ServiceProvider.GetRequiredService<ProductDbContext>();
            await context.Database.MigrateAsync(stopping);
            await ApiDatabaseRole.EnsureAsync(
                context,
                host.Services.GetRequiredService<IOptions<ApiDatabaseRoleOptions>>().Value,
                stopping
            );

            LogDatabaseUpToDate(logger);
            await host.StopAsync(CancellationToken.None);
            return Succeeded;
        }
        catch (Exception exception)
        {
            LogMigrationFailed(logger, exception);
            return Failed;
        }
    }

    [LoggerMessage(
        EventId = 1,
        Level = LogLevel.Information,
        Message = "The database is up to date."
    )]
    private static partial void LogDatabaseUpToDate(ILogger logger);

    [LoggerMessage(
        EventId = 2,
        Level = LogLevel.Critical,
        Message = "The database couldn't be migrated."
    )]
    private static partial void LogMigrationFailed(ILogger logger, Exception exception);
}
