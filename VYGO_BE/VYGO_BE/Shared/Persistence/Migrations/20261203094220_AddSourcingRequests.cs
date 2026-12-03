using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSourcingRequests : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "SourcingRequestId",
                table: "MarketplaceNotice",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "SourcingRequests",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BuyerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProductName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    CategoryCode = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    Quantity = table.Column<decimal>(type: "decimal(18,3)", precision: 18, scale: 3, nullable: false),
                    Unit = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Market = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Destination = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    NeededOn = table.Column<DateOnly>(type: "date", nullable: true),
                    Details = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    ClosedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SourcingRequests", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SourcingRequests_AspNetUsers_BuyerId",
                        column: x => x.BuyerId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SourcingProposals",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SellerProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Note = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SourcingProposals", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SourcingProposals_SellerProfiles_SellerProfileId",
                        column: x => x.SellerProfileId,
                        principalTable: "SellerProfiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SourcingProposals_SourcingRequests_RequestId",
                        column: x => x.RequestId,
                        principalTable: "SourcingRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceNotice_SourcingRequestId",
                table: "MarketplaceNotice",
                column: "SourcingRequestId");

            migrationBuilder.CreateIndex(
                name: "IX_SourcingProposals_RequestId_SellerProfileId",
                table: "SourcingProposals",
                columns: new[] { "RequestId", "SellerProfileId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SourcingProposals_SellerProfileId",
                table: "SourcingProposals",
                column: "SellerProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_SourcingRequests_BuyerId",
                table: "SourcingRequests",
                column: "BuyerId",
                unique: true,
                filter: "[ClosedAt] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_SourcingRequests_BuyerId_CreatedAt",
                table: "SourcingRequests",
                columns: new[] { "BuyerId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_SourcingRequests_ClosedAt_CategoryCode_CreatedAt",
                table: "SourcingRequests",
                columns: new[] { "ClosedAt", "CategoryCode", "CreatedAt" });

            migrationBuilder.AddForeignKey(
                name: "FK_MarketplaceNotice_SourcingRequests_SourcingRequestId",
                table: "MarketplaceNotice",
                column: "SourcingRequestId",
                principalTable: "SourcingRequests",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_MarketplaceNotice_SourcingRequests_SourcingRequestId",
                table: "MarketplaceNotice");

            migrationBuilder.DropTable(
                name: "SourcingProposals");

            migrationBuilder.DropTable(
                name: "SourcingRequests");

            migrationBuilder.DropIndex(
                name: "IX_MarketplaceNotice_SourcingRequestId",
                table: "MarketplaceNotice");

            migrationBuilder.DropColumn(
                name: "SourcingRequestId",
                table: "MarketplaceNotice");
        }
    }
}
