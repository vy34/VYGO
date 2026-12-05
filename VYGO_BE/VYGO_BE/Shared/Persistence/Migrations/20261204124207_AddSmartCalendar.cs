using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSmartCalendar : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "CalendarEventId",
                table: "MarketplaceNotice",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "CalendarOn",
                table: "MarketplaceNotice",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "CalendarStartsAt",
                table: "MarketplaceNotice",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "PersonalCalendarEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OwnerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(3000)", maxLength: 3000, nullable: false),
                    Location = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    Color = table.Column<string>(type: "nvarchar(7)", maxLength: 7, nullable: false),
                    StartLocal = table.Column<DateTime>(type: "datetime2", nullable: false),
                    EndLocal = table.Column<DateTime>(type: "datetime2", nullable: false),
                    TimeZoneId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    AllDay = table.Column<bool>(type: "bit", nullable: false),
                    Repeat = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    ReminderMinutes = table.Column<int>(type: "int", nullable: true),
                    NextReminderAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    NextReminderOn = table.Column<DateOnly>(type: "date", nullable: true),
                    LastReminderOn = table.Column<DateOnly>(type: "date", nullable: true),
                    Version = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PersonalCalendarEvents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PersonalCalendarEvents_AspNetUsers_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceNotice_CalendarEventId",
                table: "MarketplaceNotice",
                column: "CalendarEventId");

            migrationBuilder.CreateIndex(
                name: "IX_PersonalCalendarEvents_NextReminderAt",
                table: "PersonalCalendarEvents",
                column: "NextReminderAt",
                filter: "[NextReminderAt] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_PersonalCalendarEvents_OwnerId_StartLocal",
                table: "PersonalCalendarEvents",
                columns: new[] { "OwnerId", "StartLocal" });

            migrationBuilder.AddForeignKey(
                name: "FK_MarketplaceNotice_PersonalCalendarEvents_CalendarEventId",
                table: "MarketplaceNotice",
                column: "CalendarEventId",
                principalTable: "PersonalCalendarEvents",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_MarketplaceNotice_PersonalCalendarEvents_CalendarEventId",
                table: "MarketplaceNotice");

            migrationBuilder.DropTable(
                name: "PersonalCalendarEvents");

            migrationBuilder.DropIndex(
                name: "IX_MarketplaceNotice_CalendarEventId",
                table: "MarketplaceNotice");

            migrationBuilder.DropColumn(
                name: "CalendarEventId",
                table: "MarketplaceNotice");

            migrationBuilder.DropColumn(
                name: "CalendarOn",
                table: "MarketplaceNotice");

            migrationBuilder.DropColumn(
                name: "CalendarStartsAt",
                table: "MarketplaceNotice");
        }
    }
}
