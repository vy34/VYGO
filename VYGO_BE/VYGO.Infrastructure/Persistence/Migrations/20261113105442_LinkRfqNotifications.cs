using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class LinkRfqNotifications : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "RfqId",
                table: "MarketplaceNotice",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceNotice_RfqId",
                table: "MarketplaceNotice",
                column: "RfqId");

            migrationBuilder.AddForeignKey(
                name: "FK_MarketplaceNotice_Rfqs_RfqId",
                table: "MarketplaceNotice",
                column: "RfqId",
                principalTable: "Rfqs",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_MarketplaceNotice_Rfqs_RfqId",
                table: "MarketplaceNotice");

            migrationBuilder.DropIndex(
                name: "IX_MarketplaceNotice_RfqId",
                table: "MarketplaceNotice");

            migrationBuilder.DropColumn(
                name: "RfqId",
                table: "MarketplaceNotice");
        }
    }
}
