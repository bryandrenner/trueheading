using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace B2cStarter.IdentityStore.Migrations
{
    /// <inheritdoc />
    public partial class AddEmailChangeLinks : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "continued_at",
                table: "pending_email_changes",
                type: "timestamp with time zone",
                nullable: true
            );

            migrationBuilder.AddColumn<byte[]>(
                name: "link_token_hash",
                table: "pending_email_changes",
                type: "bytea",
                nullable: true
            );

            migrationBuilder.CreateIndex(
                name: "ix_pending_email_changes_link_token_hash",
                table: "pending_email_changes",
                column: "link_token_hash",
                unique: true
            );
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ix_pending_email_changes_link_token_hash",
                table: "pending_email_changes"
            );

            migrationBuilder.DropColumn(name: "continued_at", table: "pending_email_changes");

            migrationBuilder.DropColumn(name: "link_token_hash", table: "pending_email_changes");
        }
    }
}
