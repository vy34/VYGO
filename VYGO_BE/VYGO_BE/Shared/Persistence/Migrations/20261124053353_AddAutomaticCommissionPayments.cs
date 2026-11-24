using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddAutomaticCommissionPayments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Purpose",
                table: "BankPaymentRequest",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Order");

            migrationBuilder.AddColumn<string>(
                name: "Purpose",
                table: "BankOutboxMessage",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "Order");

            migrationBuilder.AddColumn<bool>(
                name: "IsPlatform",
                table: "BankCompany",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "CommissionBankAllocation",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PaymentRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BankTransactionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CommissionPaymentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CommissionReceiptId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(19,0)", precision: 19, scale: 0, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CommissionBankAllocation", x => x.Id);
                    table.CheckConstraint("CK_CommissionBankAllocation_Amount", "[Amount] > 0");
                    table.ForeignKey(
                        name: "FK_CommissionBankAllocation_BankPaymentRequest_PaymentRequestId",
                        column: x => x.PaymentRequestId,
                        principalTable: "BankPaymentRequest",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CommissionBankAllocation_BankTransaction_BankTransactionId",
                        column: x => x.BankTransactionId,
                        principalTable: "BankTransaction",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CommissionBankAllocation_CommissionPayment_CommissionPaymentId",
                        column: x => x.CommissionPaymentId,
                        principalTable: "CommissionPayment",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CommissionBankAllocation_MarketplaceCommissionReceipt_CommissionReceiptId",
                        column: x => x.CommissionReceiptId,
                        principalTable: "MarketplaceCommissionReceipt",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BankCompany_IsPlatform",
                table: "BankCompany",
                column: "IsPlatform",
                unique: true,
                filter: "[IsPlatform] = 1");

            migrationBuilder.CreateIndex(
                name: "IX_CommissionBankAllocation_BankTransactionId",
                table: "CommissionBankAllocation",
                column: "BankTransactionId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CommissionBankAllocation_CommissionPaymentId",
                table: "CommissionBankAllocation",
                column: "CommissionPaymentId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CommissionBankAllocation_CommissionReceiptId",
                table: "CommissionBankAllocation",
                column: "CommissionReceiptId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CommissionBankAllocation_PaymentRequestId",
                table: "CommissionBankAllocation",
                column: "PaymentRequestId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CommissionBankAllocation");

            migrationBuilder.DropIndex(
                name: "IX_BankCompany_IsPlatform",
                table: "BankCompany");

            migrationBuilder.DropColumn(
                name: "Purpose",
                table: "BankPaymentRequest");

            migrationBuilder.DropColumn(
                name: "Purpose",
                table: "BankOutboxMessage");

            migrationBuilder.DropColumn(
                name: "IsPlatform",
                table: "BankCompany");
        }
    }
}
