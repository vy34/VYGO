using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ReplaceLegacyRfqWithDocumentWorkflow : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "RfqRevision",
                table: "SalesDocument",
                type: "int",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<string>(
                name: "Number",
                table: "Rfqs",
                type: "nvarchar(40)",
                maxLength: 40,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<int>(
                name: "Revision",
                table: "Rfqs",
                type: "int",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "SubmittedAt",
                table: "Rfqs",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "RfqAttachment",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RfqId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    ContentType = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Content = table.Column<byte[]>(type: "varbinary(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RfqAttachment", x => x.Id);
                    table.ForeignKey(
                        name: "FK_RfqAttachment_Rfqs_RfqId",
                        column: x => x.RfqId,
                        principalTable: "Rfqs",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "RfqCommand",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ActorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Key = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RfqId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Fingerprint = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RfqCommand", x => x.Id);
                    table.ForeignKey(
                        name: "FK_RfqCommand_Rfqs_RfqId",
                        column: x => x.RfqId,
                        principalTable: "Rfqs",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "RfqSnapshot",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RfqId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    Subject = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Message = table.Column<string>(type: "nvarchar(3000)", maxLength: 3000, nullable: false),
                    ItemsJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    TermsJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    PublishedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RfqSnapshot", x => x.Id);
                    table.ForeignKey(
                        name: "FK_RfqSnapshot_Rfqs_RfqId",
                        column: x => x.RfqId,
                        principalTable: "Rfqs",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Rfqs_BuyerId_Number",
                table: "Rfqs",
                columns: new[] { "BuyerId", "Number" },
                unique: true,
                filter: "[Number] <> N''");

            migrationBuilder.CreateIndex(
                name: "IX_RfqAttachment_RfqId",
                table: "RfqAttachment",
                column: "RfqId");

            migrationBuilder.CreateIndex(
                name: "IX_RfqCommand_ActorId_Key",
                table: "RfqCommand",
                columns: new[] { "ActorId", "Key" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_RfqCommand_RfqId",
                table: "RfqCommand",
                column: "RfqId");

            migrationBuilder.CreateIndex(
                name: "IX_RfqSnapshot_RfqId_Revision",
                table: "RfqSnapshot",
                columns: new[] { "RfqId", "Revision" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RfqAttachment");

            migrationBuilder.DropTable(
                name: "RfqCommand");

            migrationBuilder.DropTable(
                name: "RfqSnapshot");

            migrationBuilder.DropIndex(
                name: "IX_Rfqs_BuyerId_Number",
                table: "Rfqs");

            migrationBuilder.DropColumn(
                name: "RfqRevision",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "Number",
                table: "Rfqs");

            migrationBuilder.DropColumn(
                name: "Revision",
                table: "Rfqs");

            migrationBuilder.DropColumn(
                name: "SubmittedAt",
                table: "Rfqs");
        }
    }
}
