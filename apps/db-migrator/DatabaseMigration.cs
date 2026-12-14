using B2cStarter.Database;
using B2cStarter.IdentityStore;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace B2cStarter.DbMigrator;

/// <summary>
/// Applies the migrations that each database lacks, and brings each host's role up to
/// date, then returns the process's exit code, which is what stops a rollout, or the
/// hosts that wait for this locally.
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
            var services = scope.ServiceProvider;

            var apiRole = services.GetRequiredService<IOptions<ApiDatabaseRoleOptions>>().Value;
            await MigrateAsync(
                services.GetRequiredService<ProductDbContext>(),
                apiRole.Username,
                apiRole.Password,
                stopping
            );
            LogDatabaseUpToDate(logger, "product");

            var identityRole = services
                .GetRequiredService<IOptions<IdentityDatabaseRoleOptions>>()
                .Value;
            await MigrateAsync(
                services.GetRequiredService<IdentityStoreDbContext>(),
                identityRole.Username,
                identityRole.Password,
                stopping
            );
            LogDatabaseUpToDate(logger, "identity");

            await host.StopAsync(CancellationToken.None);
            return Succeeded;
        }
        catch (Exception exception)
        {
            LogMigrationFailed(logger, exception);
            return Failed;
        }
    }

    // `MigrateAsync` creates the database first if it doesn't exist, such as the
    // identity database on a server that so far has only the product's.
    private static async Task MigrateAsync(
        DbContext context,
        string roleUsername,
        string rolePassword,
        CancellationToken cancellationToken
    )
    {
        await context.Database.MigrateAsync(cancellationToken);
        await DatabaseRole.EnsureAsync(context, roleUsername, rolePassword, cancellationToken);
    }

    [LoggerMessage(
        EventId = 4001,
        Level = LogLevel.Information,
        Message = "The {Database} database is up to date."
    )]
    private static partial void LogDatabaseUpToDate(ILogger logger, string database);

    [LoggerMessage(
        EventId = 4002,
        Level = LogLevel.Critical,
        Message = "The databases couldn't be migrated."
    )]
    private static partial void LogMigrationFailed(ILogger logger, Exception exception);
}
