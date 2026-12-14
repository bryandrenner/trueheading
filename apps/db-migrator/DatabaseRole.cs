using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using OpenTelemetry;

namespace B2cStarter.DbMigrator;

/// <summary>
/// Creates the role that a host connects to its database as, or brings it up to date,
/// so that the role's password follows its secret, and the role can use each table that
/// the migrations add. Row-level security doesn't apply to a table's owner, and the
/// tables' owner is the role that runs the migrations, so each host needs another.
/// </summary>
/// <remarks>
/// A role belongs to the whole server, but what it's granted here applies only in the
/// database that <paramref name="context"/> connects to, so that the API's role can't
/// read the identity host's tables, nor the identity host's the API's.
/// </remarks>
internal static class DatabaseRole
{
    // PostgreSQL takes no parameters in these statements, so `format` quotes the name
    // and the password. It's the server's quoting, so no password's characters can
    // break it. `ALTER DEFAULT PRIVILEGES` covers what this same role creates later,
    // in this database, so that a migration's new table needs no grant of its own. The
    // migrations' history is the DB migrator's alone.
    private const string StatementsForRole = """
        SELECT format(
            CASE WHEN EXISTS (SELECT FROM pg_roles WHERE rolname = @name)
                THEN 'ALTER' ELSE 'CREATE'
            END || $sql$ ROLE %1$I LOGIN PASSWORD %2$L;
            GRANT USAGE ON SCHEMA public TO %1$I;
            GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %1$I;
            REVOKE ALL ON "__EFMigrationsHistory" FROM %1$I;
            ALTER DEFAULT PRIVILEGES IN SCHEMA public
                GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %1$I;
            $sql$,
            @name,
            @password
        )
        """;

    /// <summary>
    /// Creates or updates the role, and grants it the use of the tables in the database
    /// that <paramref name="context"/> connects to.
    /// </summary>
    public static async Task EnsureAsync(
        DbContext context,
        string username,
        string password,
        CancellationToken cancellationToken
    )
    {
        // On the connection, rather than through EF Core, which would log the
        // statements, with the password in them.
        var connection = context.Database.GetDbConnection();
        await context.Database.OpenConnectionAsync(cancellationToken);
        try
        {
            var statements = await StatementsAsync(
                connection,
                username,
                password,
                cancellationToken
            );
            await using var command = connection.CreateCommand();
            command.CommandText = statements;

            // Untraced too, since a query's span has its text.
            using var untraced = SuppressInstrumentationScope.Begin();
            await command.ExecuteNonQueryAsync(cancellationToken);
        }
        finally
        {
            await context.Database.CloseConnectionAsync();
        }
    }

    private static async Task<string> StatementsAsync(
        DbConnection connection,
        string username,
        string password,
        CancellationToken cancellationToken
    )
    {
        await using var command = connection.CreateCommand();
        command.CommandText = StatementsForRole;
        command.Parameters.Add(new NpgsqlParameter("name", username));
        command.Parameters.Add(new NpgsqlParameter("password", password));

        return (string)(await command.ExecuteScalarAsync(cancellationToken))!;
    }
}
