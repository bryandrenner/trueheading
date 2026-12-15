using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace B2cStarter.Database.Migrations
{
    /// <inheritdoc />
    public partial class ExcludeTrashFromBusinessItemUniqueIndexes : Migration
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
        }
    }
}
