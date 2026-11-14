using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ProtectDirectQuotationConversion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "DirectQuotationRootId",
                table: "SalesDocument",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_SalesDocument_DirectQuotationRootId",
                table: "SalesDocument",
                column: "DirectQuotationRootId",
                unique: true,
                filter: "[DirectQuotationRootId] IS NOT NULL AND [State] <> N'Cancelled'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_SalesDocument_DirectQuotationRootId",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "DirectQuotationRootId",
                table: "SalesDocument");
        }
    }
}
