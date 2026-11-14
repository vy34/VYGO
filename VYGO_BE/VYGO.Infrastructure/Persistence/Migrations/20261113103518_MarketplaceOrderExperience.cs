using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class MarketplaceOrderExperience : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "BuyerPlacedOrder",
                table: "SalesDocument",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "SellerEditingProposal",
                table: "SalesDocument",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "MarketplaceFeeStatement",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SellerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Currency = table.Column<string>(type: "nvarchar(3)", maxLength: 3, nullable: false),
                    PeriodFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    PeriodTo = table.Column<DateOnly>(type: "date", nullable: false),
                    DueOn = table.Column<DateOnly>(type: "date", nullable: false),
                    SnapshotJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    CreatedBy = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RequestKey = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Fingerprint = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    RemindedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MarketplaceFeeStatement", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "MarketplaceNotice",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DocumentId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Title = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    ReadAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MarketplaceNotice", x => x.Id);
                    table.ForeignKey(
                        name: "FK_MarketplaceNotice_SalesDocument_DocumentId",
                        column: x => x.DocumentId,
                        principalTable: "SalesDocument",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "MarketplaceSalesSettings",
                columns: table => new
                {
                    OrganizationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RequireApproval = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MarketplaceSalesSettings", x => x.OrganizationId);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceFeeStatement_CreatedBy_RequestKey",
                table: "MarketplaceFeeStatement",
                columns: new[] { "CreatedBy", "RequestKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceFeeStatement_SellerId_CreatedAt",
                table: "MarketplaceFeeStatement",
                columns: new[] { "SellerId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceNotice_DocumentId",
                table: "MarketplaceNotice",
                column: "DocumentId");

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceNotice_UserId_CreatedAt",
                table: "MarketplaceNotice",
                columns: new[] { "UserId", "CreatedAt" });
            // Preserve existing explicit staff/multi-reviewer routing; small owner-only sellers use the simple flow.
            migrationBuilder.Sql("""
                INSERT INTO [MarketplaceSalesSettings] ([OrganizationId], [RequireApproval])
                SELECT DISTINCT d.[OrganizationId], CAST(1 AS bit)
                FROM [SalesDocument] d
                WHERE d.[ApprovalMode] <> N'Sequential'
                    OR EXISTS (SELECT 1 FROM [SalesApproval] a WHERE a.[DocumentId] = d.[Id] AND a.[UserId] <> d.[OrganizationId]);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MarketplaceFeeStatement");

            migrationBuilder.DropTable(
                name: "MarketplaceNotice");

            migrationBuilder.DropTable(
                name: "MarketplaceSalesSettings");

            migrationBuilder.DropColumn(
                name: "BuyerPlacedOrder",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "SellerEditingProposal",
                table: "SalesDocument");
        }
    }
}
