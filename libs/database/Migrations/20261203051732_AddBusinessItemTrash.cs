using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace B2cStarter.Database.Migrations
{
    /// <summary>
    /// The BusinessItem trash: when each item was moved there, which none is yet, and an
    /// index that lists the trash with the latest first.
    /// </summary>
    public partial class AddBusinessItemTrash : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "deleted_at",
                table: "business_items",
                type: "timestamp with time zone",
                nullable: true
            );

            migrationBuilder.CreateIndex(
                name: "ix_business_items_team_id_deleted_at_id",
                table: "business_items",
                columns: new[] { "team_id", "deleted_at", "id" }
            );
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_business_items_team_id_deleted_at_id",
                table: "business_items"
            );

            migrationBuilder.DropColumn(name: "deleted_at", table: "business_items");
        }
    }
}
