using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace B2cStarter.Database.Migrations
{
    /// <inheritdoc />
    public partial class ListDraftsByWhenTheyChanged : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_is_draft_id",
                table: "business_items"
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_updated_at_id",
                table: "business_items",
                columns: new[] { "team_id", "updated_at", "id" }
            );
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_updated_at_id",
                table: "business_items"
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_is_draft_id",
                table: "business_items",
                columns: new[] { "team_id", "is_draft", "id" }
            );
        }
    }
}
