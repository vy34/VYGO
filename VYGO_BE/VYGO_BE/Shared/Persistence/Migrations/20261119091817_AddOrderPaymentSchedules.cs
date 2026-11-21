using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddOrderPaymentSchedules : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateOnly>(
                name: "GoodsReceivedOn",
                table: "SalesDocument",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PaymentApplicationsJson",
                table: "SalesDocument",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateOnly>(
                name: "PaymentDate",
                table: "SalesDocument",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PaymentScheduleJson",
                table: "SalesDocument",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "PaymentScheduleProposalJson",
                table: "SalesDocument",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<int>(
                name: "PaymentScheduleRevision",
                table: "SalesDocument",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "PaymentScheduleReminder",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    InstallmentKey = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    DueOn = table.Column<DateOnly>(type: "date", nullable: false),
                    Stage = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PaymentScheduleReminder", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PaymentScheduleReminder_SalesDocument_OrderId",
                        column: x => x.OrderId,
                        principalTable: "SalesDocument",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PaymentScheduleReminder_OrderId_Revision_InstallmentKey_DueOn_Stage",
                table: "PaymentScheduleReminder",
                columns: new[] { "OrderId", "Revision", "InstallmentKey", "DueOn", "Stage" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PaymentScheduleReminder");

            migrationBuilder.DropColumn(
                name: "GoodsReceivedOn",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "PaymentApplicationsJson",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "PaymentDate",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "PaymentScheduleJson",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "PaymentScheduleProposalJson",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "PaymentScheduleRevision",
                table: "SalesDocument");
        }
    }
}
