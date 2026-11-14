using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSupplierConversations : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ConversationId",
                table: "MarketplaceNotice",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "SupplierConversation",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SellerProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BuyerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SupplierConversation", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SupplierConversation_AspNetUsers_BuyerId",
                        column: x => x.BuyerId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SupplierConversation_SellerProfiles_SellerProfileId",
                        column: x => x.SellerProfileId,
                        principalTable: "SellerProfiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SupplierChatMessage",
                columns: table => new
                {
                    Id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    ConversationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SenderId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RequestKey = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Text = table.Column<string>(type: "nvarchar(3000)", maxLength: 3000, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SupplierChatMessage", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SupplierChatMessage_AspNetUsers_SenderId",
                        column: x => x.SenderId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SupplierChatMessage_SupplierConversation_ConversationId",
                        column: x => x.ConversationId,
                        principalTable: "SupplierConversation",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceNotice_ConversationId",
                table: "MarketplaceNotice",
                column: "ConversationId");

            migrationBuilder.CreateIndex(
                name: "IX_SupplierChatMessage_ConversationId_Id",
                table: "SupplierChatMessage",
                columns: new[] { "ConversationId", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_SupplierChatMessage_SenderId_RequestKey",
                table: "SupplierChatMessage",
                columns: new[] { "SenderId", "RequestKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SupplierConversation_BuyerId_SellerProfileId",
                table: "SupplierConversation",
                columns: new[] { "BuyerId", "SellerProfileId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SupplierConversation_SellerProfileId",
                table: "SupplierConversation",
                column: "SellerProfileId");

            migrationBuilder.CreateIndex(
                name: "IX_SupplierConversation_UpdatedAt",
                table: "SupplierConversation",
                column: "UpdatedAt");

            migrationBuilder.AddForeignKey(
                name: "FK_MarketplaceNotice_SupplierConversation_ConversationId",
                table: "MarketplaceNotice",
                column: "ConversationId",
                principalTable: "SupplierConversation",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_MarketplaceNotice_SupplierConversation_ConversationId",
                table: "MarketplaceNotice");

            migrationBuilder.DropTable(
                name: "SupplierChatMessage");

            migrationBuilder.DropTable(
                name: "SupplierConversation");

            migrationBuilder.DropIndex(
                name: "IX_MarketplaceNotice_ConversationId",
                table: "MarketplaceNotice");

            migrationBuilder.DropColumn(
                name: "ConversationId",
                table: "MarketplaceNotice");
        }
    }
}
