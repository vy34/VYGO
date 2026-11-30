using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddQuotationDeliveryPolicies : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "DeliveryLeadDays",
                table: "SalesDocument",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DeliveryMode",
                table: "SalesDocument",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "LimitOrderQuantity",
                table: "SalesDocument",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateOnly>(
                name: "QuotedDeliveryOn",
                table: "SalesDocument",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "RequestedDeliveryOn",
                table: "SalesDocument",
                type: "date",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DeliveryLeadDays",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "DeliveryMode",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "LimitOrderQuantity",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "QuotedDeliveryOn",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "RequestedDeliveryOn",
                table: "SalesDocument");
        }
    }
}
