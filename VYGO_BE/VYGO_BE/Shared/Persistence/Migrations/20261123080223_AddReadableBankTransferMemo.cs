using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddReadableBankTransferMemo : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "TransferMemo",
                table: "BankPaymentRequest",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateIndex(
                name: "IX_BankPaymentRequest_BankAccountXid_CreatedAt",
                table: "BankPaymentRequest",
                columns: new[] { "BankAccountXid", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_BankPaymentRequest_BankAccountXid_CreatedAt",
                table: "BankPaymentRequest");

            migrationBuilder.DropColumn(
                name: "TransferMemo",
                table: "BankPaymentRequest");
        }
    }
}
