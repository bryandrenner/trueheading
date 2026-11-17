using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace B2cStarter.Database.Migrations
{
    /// <summary>
    /// BusinessItems, the exemplar of a team-owned table, with its row-level security
    /// policy, as <c>IsolateTeams</c> gives each team-owned table one.
    /// </summary>
    public partial class AddBusinessItems : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder
                .AlterDatabase()
                .Annotation(
                    "Npgsql:CollationDefinition:case_insensitive",
                    "und-u-ks-level2,und-u-ks-level2,icu,False"
                );

            migrationBuilder.CreateTable(
                name: "business_items",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    team_id = table.Column<Guid>(type: "uuid", nullable: false),
                    canonical_id = table.Column<string>(
                        type: "character varying(64)",
                        maxLength: 64,
                        nullable: false,
                        collation: "case_insensitive"
                    ),
                    name = table.Column<string>(
                        type: "character varying(200)",
                        maxLength: 200,
                        nullable: false
                    ),
                    starts_at = table.Column<DateTimeOffset>(
                        type: "timestamp with time zone",
                        nullable: false
                    ),
                    ends_at = table.Column<DateTimeOffset>(
                        type: "timestamp with time zone",
                        nullable: false
                    ),
                    measure = table.Column<decimal>(
                        type: "numeric(18,4)",
                        precision: 18,
                        scale: 4,
                        nullable: false
                    ),
                    rank = table.Column<int>(type: "integer", nullable: false),
                    tier = table.Column<string>(
                        type: "character varying(1)",
                        maxLength: 1,
                        nullable: false
                    ),
                    notes = table.Column<string>(
                        type: "character varying(4000)",
                        maxLength: 4000,
                        nullable: true
                    ),
                    created_at = table.Column<DateTimeOffset>(
                        type: "timestamp with time zone",
                        nullable: false
                    ),
                    created_by = table.Column<Guid>(type: "uuid", nullable: false),
                    created_device = table.Column<string>(
                        type: "character varying(64)",
                        maxLength: 64,
                        nullable: true
                    ),
                    updated_at = table.Column<DateTimeOffset>(
                        type: "timestamp with time zone",
                        nullable: false
                    ),
                    updated_by = table.Column<Guid>(type: "uuid", nullable: false),
                    updated_device = table.Column<string>(
                        type: "character varying(64)",
                        maxLength: 64,
                        nullable: true
                    ),
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_business_items", x => x.id);
                    table.CheckConstraint(
                        "ck_business_items_ends_at_starts_at",
                        "ends_at >= starts_at"
                    );
                    table.CheckConstraint("ck_business_items_tier", "tier IN ('A', 'B', 'C')");
                    table.ForeignKey(
                        name: "fk_business_items_teams_team_id",
                        column: x => x.team_id,
                        principalTable: "teams",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade
                    );
                    table.ForeignKey(
                        name: "fk_business_items_users_created_by",
                        column: x => x.created_by,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict
                    );
                    table.ForeignKey(
                        name: "fk_business_items_users_updated_by",
                        column: x => x.updated_by,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict
                    );
                }
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_created_by",
                table: "business_items",
                column: "created_by"
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_canonical_id",
                table: "business_items",
                columns: new[] { "team_id", "canonical_id" },
                unique: true
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_rank",
                table: "business_items",
                columns: new[] { "team_id", "rank" },
                unique: true
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_updated_by",
                table: "business_items",
                column: "updated_by"
            );

            migrationBuilder.Sql(
                """
                ALTER TABLE business_items ENABLE ROW LEVEL SECURITY;
                CREATE POLICY team_isolation ON business_items USING (team_id = acting_team_id());
                """
            );
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP POLICY team_isolation ON business_items;");

            migrationBuilder.DropTable(name: "business_items");

            migrationBuilder
                .AlterDatabase()
                .OldAnnotation(
                    "Npgsql:CollationDefinition:case_insensitive",
                    "und-u-ks-level2,und-u-ks-level2,icu,False"
                );
        }
    }
}
