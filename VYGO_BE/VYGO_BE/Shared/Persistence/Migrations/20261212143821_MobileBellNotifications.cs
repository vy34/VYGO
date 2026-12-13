using System;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Api.Shared.Persistence.Migrations
{
    [DbContext(typeof(VygoDbContext))]
    [Migration("20261212143821_MobileBellNotifications")]
    public sealed class MobileBellNotifications : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Locale",
                table: "OrderPushDevice",
                type: "varchar(2)",
                unicode: false,
                maxLength: 2,
                nullable: false,
                defaultValue: "vi");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "RegisteredAt",
                table: "OrderPushDevice",
                type: "datetimeoffset",
                nullable: false,
                defaultValueSql: "SYSUTCDATETIME()");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "MobilePushCompletedAt",
                table: "MarketplaceNotice",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "MobilePushNextAttemptAt",
                table: "MarketplaceNotice",
                type: "datetimeoffset",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Locale",
                table: "OrderPushDevice");

            migrationBuilder.DropColumn(
                name: "RegisteredAt",
                table: "OrderPushDevice");

            migrationBuilder.DropColumn(
                name: "MobilePushCompletedAt",
                table: "MarketplaceNotice");

            migrationBuilder.DropColumn(
                name: "MobilePushNextAttemptAt",
                table: "MarketplaceNotice");
        }
    }
}
