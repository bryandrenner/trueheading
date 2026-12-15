using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace B2cStarter.Database.Migrations
{
    /// <inheritdoc />
    public partial class IndexSubitemTrash : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "ix_subitems_business_item_id_deleted_at_id",
                table: "subitems",
                columns: new[] { "business_item_id", "deleted_at", "id" }
            );
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_subitems_business_item_id_deleted_at_id",
                table: "subitems"
            );
        }
    }
}
