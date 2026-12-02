using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace B2cStarter.Database.Migrations
{
    /// <summary>
    /// An index for each field that a team's BusinessItems can be sorted by, besides the
    /// canonical ID and the rank, whose unique indexes serve their sorts.
    /// </summary>
    public partial class AddBusinessItemSortIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_ends_at_id",
                table: "business_items",
                columns: new[] { "team_id", "ends_at", "id" }
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_is_draft_id",
                table: "business_items",
                columns: new[] { "team_id", "is_draft", "id" }
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_measure_id",
                table: "business_items",
                columns: new[] { "team_id", "measure", "id" }
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_name_id",
                table: "business_items",
                columns: new[] { "team_id", "name", "id" }
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_starts_at_id",
                table: "business_items",
                columns: new[] { "team_id", "starts_at", "id" }
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_tier_id",
                table: "business_items",
                columns: new[] { "team_id", "tier", "id" }
            );
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_ends_at_id",
                table: "business_items"
            );

            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_is_draft_id",
                table: "business_items"
            );

            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_measure_id",
                table: "business_items"
            );

            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_name_id",
                table: "business_items"
            );

            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_starts_at_id",
                table: "business_items"
            );

            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_tier_id",
                table: "business_items"
            );
        }
    }
}
