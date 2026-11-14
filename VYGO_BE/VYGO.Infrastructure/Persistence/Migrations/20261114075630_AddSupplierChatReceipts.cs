using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSupplierChatReceipts : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<long>(
                name: "BuyerDeliveredThrough",
                table: "SupplierConversation",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<long>(
                name: "BuyerReadThrough",
                table: "SupplierConversation",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<long>(
                name: "SellerDeliveredThrough",
                table: "SupplierConversation",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<long>(
                name: "SellerReadThrough",
                table: "SupplierConversation",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "BuyerDeliveredThrough",
                table: "SupplierConversation");

            migrationBuilder.DropColumn(
                name: "BuyerReadThrough",
                table: "SupplierConversation");

            migrationBuilder.DropColumn(
                name: "SellerDeliveredThrough",
                table: "SupplierConversation");

            migrationBuilder.DropColumn(
                name: "SellerReadThrough",
                table: "SupplierConversation");
        }
    }
}
