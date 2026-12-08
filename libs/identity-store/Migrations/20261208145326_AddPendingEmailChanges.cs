using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace B2cStarter.IdentityStore.Migrations
{
    /// <inheritdoc />
    public partial class AddPendingEmailChanges : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "pending_email_changes",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    identity_id = table.Column<Guid>(type: "uuid", nullable: false),
                    email = table.Column<string>(
                        type: "character varying(256)",
                        maxLength: 256,
                        nullable: false
                    ),
                    normalized_email = table.Column<string>(
                        type: "character varying(256)",
                        maxLength: 256,
                        nullable: false
                    ),
                    code_hash = table.Column<byte[]>(type: "bytea", nullable: false),
                    browser_binding_hash = table.Column<byte[]>(type: "bytea", nullable: false),
                    return_url = table.Column<string>(
                        type: "character varying(4096)",
                        maxLength: 4096,
                        nullable: true
                    ),
                    requested_at = table.Column<DateTimeOffset>(
                        type: "timestamp with time zone",
                        nullable: false
                    ),
                    expires_at = table.Column<DateTimeOffset>(
                        type: "timestamp with time zone",
                        nullable: false
                    ),
                    wrong_codes = table.Column<int>(type: "integer", nullable: false),
                    superseded_at = table.Column<DateTimeOffset>(
                        type: "timestamp with time zone",
                        nullable: true
                    ),
                    used_at = table.Column<DateTimeOffset>(
                        type: "timestamp with time zone",
                        nullable: true
                    ),
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_pending_email_changes", x => x.id);
                    table.ForeignKey(
                        name: "fk_pending_email_changes_identities_identity_id",
                        column: x => x.identity_id,
                        principalTable: "identities",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade
                    );
                }
            );

            migrationBuilder.CreateIndex(
                name: "ix_pending_email_changes_browser_binding_hash",
                table: "pending_email_changes",
                column: "browser_binding_hash",
                unique: true
            );

            migrationBuilder.CreateIndex(
                name: "ix_pending_email_changes_identity_id",
                table: "pending_email_changes",
                column: "identity_id"
            );

            migrationBuilder.CreateIndex(
                name: "ix_pending_email_changes_normalized_email_requested_at",
                table: "pending_email_changes",
                columns: new[] { "normalized_email", "requested_at" }
            );
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "pending_email_changes");
        }
    }
}
