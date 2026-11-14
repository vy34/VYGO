using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CompleteSalesSettlement : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "ClosedQuantity",
                table: "SalesLine",
                type: "decimal(28,6)",
                precision: 28,
                scale: 6,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<Guid>(
                name: "CaseId",
                table: "SalesHold",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "CompletedAt",
                table: "SalesDocument",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "RelatedReturnId",
                table: "SalesDocument",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "SalesCase",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OpenedBy = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProposedByBuyer = table.Column<bool>(type: "bit", nullable: false),
                    State = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(3000)", maxLength: 3000, nullable: false),
                    Resolution = table.Column<string>(type: "nvarchar(3000)", maxLength: 3000, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    ResolvedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SalesCase", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SalesCase_SalesDocument_OrderId",
                        column: x => x.OrderId,
                        principalTable: "SalesDocument",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SalesPaymentAllocation",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PaymentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    InvoiceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(28,6)", precision: 28, scale: 6, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SalesPaymentAllocation", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SalesPaymentAllocation_SalesDocument_InvoiceId",
                        column: x => x.InvoiceId,
                        principalTable: "SalesDocument",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SalesPaymentAllocation_SalesDocument_PaymentId",
                        column: x => x.PaymentId,
                        principalTable: "SalesDocument",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_SalesHold_CaseId",
                table: "SalesHold",
                column: "CaseId");

            migrationBuilder.CreateIndex(
                name: "IX_SalesDocument_RelatedReturnId",
                table: "SalesDocument",
                column: "RelatedReturnId");

            migrationBuilder.CreateIndex(
                name: "IX_SalesCase_OrderId",
                table: "SalesCase",
                column: "OrderId");

            migrationBuilder.CreateIndex(
                name: "IX_SalesPaymentAllocation_InvoiceId",
                table: "SalesPaymentAllocation",
                column: "InvoiceId");

            migrationBuilder.CreateIndex(
                name: "IX_SalesPaymentAllocation_PaymentId_InvoiceId",
                table: "SalesPaymentAllocation",
                columns: new[] { "PaymentId", "InvoiceId" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_SalesDocument_SalesDocument_RelatedReturnId",
                table: "SalesDocument",
                column: "RelatedReturnId",
                principalTable: "SalesDocument",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_SalesHold_SalesCase_CaseId",
                table: "SalesHold",
                column: "CaseId",
                principalTable: "SalesCase",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
            // Preserve the original one-invoice payment allocation without inventing cash confirmations.
            migrationBuilder.Sql("""
                INSERT INTO [SalesPaymentAllocation] ([Id], [PaymentId], [InvoiceId], [Amount])
                SELECT NEWID(), p.[Id], i.[Id], p.[PaidAmount]
                FROM [SalesDocument] p JOIN [SalesDocument] i ON p.[SourceId] = i.[Id]
                WHERE p.[Kind] = N'Payment' AND i.[Kind] = N'Invoice' AND p.[PaidAmount] > 0;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_SalesDocument_SalesDocument_RelatedReturnId",
                table: "SalesDocument");

            migrationBuilder.DropForeignKey(
                name: "FK_SalesHold_SalesCase_CaseId",
                table: "SalesHold");

            migrationBuilder.DropTable(
                name: "SalesCase");

            migrationBuilder.DropTable(
                name: "SalesPaymentAllocation");

            migrationBuilder.DropIndex(
                name: "IX_SalesHold_CaseId",
                table: "SalesHold");

            migrationBuilder.DropIndex(
                name: "IX_SalesDocument_RelatedReturnId",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "ClosedQuantity",
                table: "SalesLine");

            migrationBuilder.DropColumn(
                name: "CaseId",
                table: "SalesHold");

            migrationBuilder.DropColumn(
                name: "CompletedAt",
                table: "SalesDocument");

            migrationBuilder.DropColumn(
                name: "RelatedReturnId",
                table: "SalesDocument");
        }
    }
}
