using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace B2cStarter.Database.Migrations
{
    /// <summary>
    /// Subitems, the exemplar of a child entity's table, with its row-level security policy,
    /// as <c>IsolateTeams</c> gives each team-owned table one. Its composite foreign key, which
    /// keeps a subitem in its business item's team, needs the unique key on
    /// <c>business_items (team_id, id)</c> that this adds.
    /// </summary>
    public partial class AddSubitems : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddUniqueConstraint(
                name: "ak_business_items_team_id_id",
                table: "business_items",
                columns: new[] { "team_id", "id" }
            );

            migrationBuilder.CreateTable(
                name: "subitems",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    team_id = table.Column<Guid>(type: "uuid", nullable: false),
                    business_item_id = table.Column<Guid>(type: "uuid", nullable: false),
                    canonical_id = table.Column<string>(
                        type: "character varying(64)",
                        maxLength: 64,
                        nullable: true,
                        collation: "case_insensitive"
                    ),
                    is_draft = table.Column<bool>(type: "boolean", nullable: false),
                    name = table.Column<string>(
                        type: "character varying(200)",
                        maxLength: 200,
                        nullable: true
                    ),
                    month = table.Column<DateOnly>(type: "date", nullable: true),
                    version = table.Column<int>(type: "integer", nullable: false, defaultValue: 1),
                    deleted_at = table.Column<DateTimeOffset>(
                        type: "timestamp with time zone",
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
                    table.PrimaryKey("pk_subitems", x => x.id);
                    table.CheckConstraint(
                        "ck_subitems_complete",
                        "is_draft OR (canonical_id IS NOT NULL AND name IS NOT NULL AND month IS NOT NULL)"
                    );
                    table.CheckConstraint("ck_subitems_month", "extract(day FROM month) = 1");
                    table.ForeignKey(
                        name: "fk_subitems_business_items_team_id_business_item_id",
                        columns: x => new { x.team_id, x.business_item_id },
                        principalTable: "business_items",
                        principalColumns: new[] { "team_id", "id" },
                        onDelete: ReferentialAction.Cascade
                    );
                    table.ForeignKey(
                        name: "fk_subitems_users_created_by",
                        column: x => x.created_by,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict
                    );
                    table.ForeignKey(
                        name: "fk_subitems_users_updated_by",
                        column: x => x.updated_by,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict
                    );
                }
            );

            migrationBuilder.CreateIndex(
                name: "ix_subitems_business_item_id_canonical_id",
                table: "subitems",
                columns: new[] { "business_item_id", "canonical_id" },
                unique: true,
                filter: "NOT is_draft AND deleted_at IS NULL"
            );

            migrationBuilder.CreateIndex(
                name: "ix_subitems_business_item_id_month",
                table: "subitems",
                columns: new[] { "business_item_id", "month" },
                unique: true,
                filter: "NOT is_draft AND deleted_at IS NULL"
            );

            migrationBuilder.CreateIndex(
                name: "ix_subitems_created_by",
                table: "subitems",
                column: "created_by"
            );

            migrationBuilder.CreateIndex(
                name: "ix_subitems_team_id_business_item_id",
                table: "subitems",
                columns: new[] { "team_id", "business_item_id" }
            );

            migrationBuilder.CreateIndex(
                name: "ix_subitems_updated_by",
                table: "subitems",
                column: "updated_by"
            );

            migrationBuilder.Sql(
                """
                ALTER TABLE subitems ENABLE ROW LEVEL SECURITY;
                CREATE POLICY team_isolation ON subitems USING (team_id = acting_team_id());
                """
            );
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DROP POLICY team_isolation ON subitems;");

            migrationBuilder.DropTable(name: "subitems");

            migrationBuilder.DropUniqueConstraint(
                name: "ak_business_items_team_id_id",
                table: "business_items"
            );
        }
    }
}
