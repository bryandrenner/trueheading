using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace B2cStarter.Database.Migrations
{
    /// <summary>
    /// Row-level security on each team-owned table, which admits a role other than the
    /// tables' owner only to the rows of the team set for the transaction, through
    /// <c>ProductDbContext.ActAsync</c>. With no team set, it admits none.
    /// </summary>
    /// <remarks>
    /// A new team-owned table gets a policy the same way, in its own migration:
    /// <code>
    /// ALTER TABLE business_items ENABLE ROW LEVEL SECURITY;
    /// CREATE POLICY team_isolation ON business_items USING (team_id = acting_team_id());
    /// </code>
    /// </remarks>
    public partial class IsolateTeams : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // The settings, as `ActAsync` sets them, with an empty one, as a setting
            // reads once its transaction has ended, as none.
            migrationBuilder.Sql(
                """
                CREATE FUNCTION acting_team_id() RETURNS uuid
                    LANGUAGE sql STABLE PARALLEL SAFE
                    RETURN nullif(current_setting('app.team_id', true), '')::uuid;

                CREATE FUNCTION acting_user_id() RETURNS uuid
                    LANGUAGE sql STABLE PARALLEL SAFE
                    RETURN nullif(current_setting('app.user_id', true), '')::uuid;
                """
            );

            // A team is its own tenant.
            migrationBuilder.Sql(
                """
                ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
                CREATE POLICY team_isolation ON teams USING (id = acting_team_id());
                """
            );

            // The user's own memberships, in every team, are how the API finds the team
            // they act in, before it's set, but only the team's may be written.
            migrationBuilder.Sql(
                """
                ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
                CREATE POLICY team_isolation ON memberships
                    USING (team_id = acting_team_id() OR user_id = acting_user_id())
                    WITH CHECK (team_id = acting_team_id());
                """
            );
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                DROP POLICY team_isolation ON memberships;
                ALTER TABLE memberships DISABLE ROW LEVEL SECURITY;
                DROP POLICY team_isolation ON teams;
                ALTER TABLE teams DISABLE ROW LEVEL SECURITY;
                DROP FUNCTION acting_user_id();
                DROP FUNCTION acting_team_id();
                """
            );
        }
    }
}
