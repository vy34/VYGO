using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class ProductEmailDigests : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "PurchasedCategoryCode",
                table: "SalesLine",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "FirstPublishedAt",
                table: "Products",
                type: "datetimeoffset",
                nullable: true);

            // Treat the existing catalog as the rollout baseline, including old unpublished entries.
            // We cannot reconstruct whether a legacy draft had already been public in the past.
            migrationBuilder.Sql("UPDATE Products SET FirstPublishedAt = CreatedAt;");
            migrationBuilder.Sql("""
                UPDATE l SET PurchasedCategoryCode = p.CategoryCode
                FROM SalesLine l
                INNER JOIN SalesDocument d ON d.Id = l.DocumentId
                INNER JOIN Products p ON p.Id = l.ProductId
                WHERE d.Kind = 'Order' AND d.State = 'Closed' AND d.CompletedAt IS NOT NULL
                    AND l.CompletedAcceptedQuantity > 0;
                """);

            migrationBuilder.CreateTable(
                name: "ProductEmailDigest",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BuyerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Day = table.Column<DateOnly>(type: "date", nullable: false),
                    State = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    PayloadJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Recipient = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    SubscriptionToken = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Attempts = table.Column<int>(type: "int", nullable: false),
                    FirstAttemptAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    NextAttemptAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    SentAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    ProviderId = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    ErrorCode = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProductEmailDigest", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ProductEmailDigest_AspNetUsers_BuyerId",
                        column: x => x.BuyerId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ProductEmailSubscription",
                columns: table => new
                {
                    BuyerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Enabled = table.Column<bool>(type: "bit", nullable: false),
                    Locale = table.Column<string>(type: "nvarchar(2)", maxLength: 2, nullable: false),
                    UnsubscribeToken = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProductEmailSubscription", x => x.BuyerId);
                    table.ForeignKey(
                        name: "FK_ProductEmailSubscription_AspNetUsers_BuyerId",
                        column: x => x.BuyerId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ProductDigestItem",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BuyerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProductId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    DigestId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    State = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProductDigestItem", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ProductDigestItem_AspNetUsers_BuyerId",
                        column: x => x.BuyerId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ProductDigestItem_ProductEmailDigest_DigestId",
                        column: x => x.DigestId,
                        principalTable: "ProductEmailDigest",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ProductDigestItem_Products_ProductId",
                        column: x => x.ProductId,
                        principalTable: "Products",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ProductDigestItem_BuyerId_ProductId",
                table: "ProductDigestItem",
                columns: new[] { "BuyerId", "ProductId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProductDigestItem_DigestId",
                table: "ProductDigestItem",
                column: "DigestId");

            migrationBuilder.CreateIndex(
                name: "IX_ProductDigestItem_ProductId",
                table: "ProductDigestItem",
                column: "ProductId");

            migrationBuilder.CreateIndex(
                name: "IX_ProductDigestItem_State_CreatedAt",
                table: "ProductDigestItem",
                columns: new[] { "State", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_ProductEmailDigest_BuyerId_Day",
                table: "ProductEmailDigest",
                columns: new[] { "BuyerId", "Day" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ProductEmailDigest_State_NextAttemptAt",
                table: "ProductEmailDigest",
                columns: new[] { "State", "NextAttemptAt" });

            migrationBuilder.CreateIndex(
                name: "IX_ProductEmailSubscription_UnsubscribeToken",
                table: "ProductEmailSubscription",
                column: "UnsubscribeToken",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ProductDigestItem");

            migrationBuilder.DropTable(
                name: "ProductEmailSubscription");

            migrationBuilder.DropTable(
                name: "ProductEmailDigest");

            migrationBuilder.DropColumn(
                name: "PurchasedCategoryCode",
                table: "SalesLine");

            migrationBuilder.DropColumn(
                name: "FirstPublishedAt",
                table: "Products");
        }
    }
}
