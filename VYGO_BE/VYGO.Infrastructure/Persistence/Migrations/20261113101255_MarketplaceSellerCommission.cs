using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class MarketplaceSellerCommission : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "MarketplaceCommissionPolicy",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SellerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Rate = table.Column<decimal>(type: "decimal(28,6)", precision: 28, scale: 6, nullable: false),
                    Terms = table.Column<string>(type: "nvarchar(3000)", maxLength: 3000, nullable: false),
                    CreatedBy = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    AcceptedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MarketplaceCommissionPolicy", x => x.Id);
                    table.ForeignKey(
                        name: "FK_MarketplaceCommissionPolicy_AspNetUsers_SellerId",
                        column: x => x.SellerId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "MarketplaceCommissionAccount",
                columns: table => new
                {
                    OrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PolicyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Rate = table.Column<decimal>(type: "decimal(28,6)", precision: 28, scale: 6, nullable: false),
                    CollectedBase = table.Column<decimal>(type: "decimal(28,6)", precision: 28, scale: 6, nullable: false),
                    Charge = table.Column<decimal>(type: "decimal(28,6)", precision: 28, scale: 6, nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MarketplaceCommissionAccount", x => x.OrderId);
                    table.ForeignKey(
                        name: "FK_MarketplaceCommissionAccount_MarketplaceCommissionPolicy_PolicyId",
                        column: x => x.PolicyId,
                        principalTable: "MarketplaceCommissionPolicy",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_MarketplaceCommissionAccount_SalesDocument_OrderId",
                        column: x => x.OrderId,
                        principalTable: "SalesDocument",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "MarketplaceCommissionEntry",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BaseChange = table.Column<decimal>(type: "decimal(28,6)", precision: 28, scale: 6, nullable: false),
                    ChargeChange = table.Column<decimal>(type: "decimal(28,6)", precision: 28, scale: 6, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MarketplaceCommissionEntry", x => x.Id);
                    table.ForeignKey(
                        name: "FK_MarketplaceCommissionEntry_MarketplaceCommissionAccount_OrderId",
                        column: x => x.OrderId,
                        principalTable: "MarketplaceCommissionAccount",
                        principalColumn: "OrderId",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "MarketplaceCommissionReceipt",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ActorId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(28,6)", precision: 28, scale: 6, nullable: false),
                    Reference = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Issuer = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MarketplaceCommissionReceipt", x => x.Id);
                    table.ForeignKey(
                        name: "FK_MarketplaceCommissionReceipt_MarketplaceCommissionAccount_OrderId",
                        column: x => x.OrderId,
                        principalTable: "MarketplaceCommissionAccount",
                        principalColumn: "OrderId",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceCommissionAccount_PolicyId",
                table: "MarketplaceCommissionAccount",
                column: "PolicyId");

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceCommissionEntry_OrderId",
                table: "MarketplaceCommissionEntry",
                column: "OrderId");

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceCommissionPolicy_SellerId_CreatedAt",
                table: "MarketplaceCommissionPolicy",
                columns: new[] { "SellerId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceCommissionReceipt_OrderId",
                table: "MarketplaceCommissionReceipt",
                column: "OrderId");

            migrationBuilder.CreateIndex(
                name: "IX_MarketplaceCommissionReceipt_Reference_Issuer",
                table: "MarketplaceCommissionReceipt",
                columns: new[] { "Reference", "Issuer" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "MarketplaceCommissionEntry");

            migrationBuilder.DropTable(
                name: "MarketplaceCommissionReceipt");

            migrationBuilder.DropTable(
                name: "MarketplaceCommissionAccount");

            migrationBuilder.DropTable(
                name: "MarketplaceCommissionPolicy");
        }
    }
}
