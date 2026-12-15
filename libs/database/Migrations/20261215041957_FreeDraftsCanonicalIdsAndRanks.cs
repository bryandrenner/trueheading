using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace B2cStarter.Database.Migrations
{
    /// <inheritdoc />
    public partial class FreeDraftsCanonicalIdsAndRanks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_canonical_id",
                table: "business_items"
            );

            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_rank",
                table: "business_items"
            );

            migrationBuilder.DropCheckConstraint(
                name: "ck_business_items_complete",
                table: "business_items"
            );

            migrationBuilder.AlterColumn<string>(
                name: "canonical_id",
                table: "business_items",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true,
                collation: "case_insensitive",
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldMaxLength: 64,
                oldCollation: "case_insensitive"
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_canonical_id",
                table: "business_items",
                columns: new[] { "team_id", "canonical_id" },
                unique: true,
                filter: "NOT is_draft AND deleted_at IS NULL"
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_rank",
                table: "business_items",
                columns: new[] { "team_id", "rank" },
                unique: true,
                filter: "NOT is_draft AND deleted_at IS NULL"
            );

            migrationBuilder.AddCheckConstraint(
                name: "ck_business_items_complete",
                table: "business_items",
                sql: "is_draft OR (canonical_id IS NOT NULL AND name IS NOT NULL AND starts_at IS NOT NULL AND ends_at IS NOT NULL AND measure IS NOT NULL AND rank IS NOT NULL AND tier IS NOT NULL)"
            );
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_canonical_id",
                table: "business_items"
            );

            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_rank",
                table: "business_items"
            );

            migrationBuilder.DropCheckConstraint(
                name: "ck_business_items_complete",
                table: "business_items"
            );

            migrationBuilder.AlterColumn<string>(
                name: "canonical_id",
                table: "business_items",
                type: "character varying(64)",
                maxLength: 64,
                nullable: false,
                defaultValue: "",
                collation: "case_insensitive",
                oldClrType: typeof(string),
                oldType: "character varying(64)",
                oldMaxLength: 64,
                oldNullable: true,
                oldCollation: "case_insensitive"
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_canonical_id",
                table: "business_items",
                columns: new[] { "team_id", "canonical_id" },
                unique: true,
                filter: "deleted_at IS NULL"
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_rank",
                table: "business_items",
                columns: new[] { "team_id", "rank" },
                unique: true,
                filter: "deleted_at IS NULL"
            );

            migrationBuilder.AddCheckConstraint(
                name: "ck_business_items_complete",
                table: "business_items",
                sql: "is_draft OR (name IS NOT NULL AND starts_at IS NOT NULL AND ends_at IS NOT NULL AND measure IS NOT NULL AND rank IS NOT NULL AND tier IS NOT NULL)"
            );
        }
    }
}
