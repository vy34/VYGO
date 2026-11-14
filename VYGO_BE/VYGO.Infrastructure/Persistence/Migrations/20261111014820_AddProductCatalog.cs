using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddProductCatalog : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ProductImages",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OwnerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Size = table.Column<long>(type: "bigint", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProductImages", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ProductImages_AspNetUsers_OwnerId",
                        column: x => x.OwnerId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "Products",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SellerProfileId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OnboardingProductId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    NameVi = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    NameEn = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    DescriptionVi = table.Column<string>(type: "nvarchar(3000)", maxLength: 3000, nullable: false),
                    DescriptionEn = table.Column<string>(type: "nvarchar(3000)", maxLength: 3000, nullable: true),
                    CategoryCode = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Unit = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    ReferencePrice = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: true),
                    Currency = table.Column<string>(type: "nvarchar(3)", maxLength: 3, nullable: false),
                    MinQuantity = table.Column<decimal>(type: "decimal(18,3)", precision: 18, scale: 3, nullable: false),
                    MonthlyCapacity = table.Column<decimal>(type: "decimal(18,3)", precision: 18, scale: 3, nullable: true),
                    Packaging = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    Status = table.Column<int>(type: "int", nullable: false),
                    ImageId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    SearchText = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Products", x => x.Id);
                    table.CheckConstraint("CK_Products_Price", "[ReferencePrice] IS NULL OR [ReferencePrice] >= 0");
                    table.CheckConstraint("CK_Products_Quantity", "[MinQuantity] > 0 AND ([MonthlyCapacity] IS NULL OR [MonthlyCapacity] >= [MinQuantity])");
                    table.CheckConstraint("CK_Products_Status", "[Status] IN (0, 1)");
                    table.ForeignKey(
                        name: "FK_Products_ProductImages_ImageId",
                        column: x => x.ImageId,
                        principalTable: "ProductImages",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Products_SellerProfiles_SellerProfileId",
                        column: x => x.SellerProfileId,
                        principalTable: "SellerProfiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Products_SupplierCategories_CategoryCode",
                        column: x => x.CategoryCode,
                        principalTable: "SupplierCategories",
                        principalColumn: "Code",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ProductMarkets",
                columns: table => new
                {
                    ProductId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    MarketCode = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProductMarkets", x => new { x.ProductId, x.MarketCode });
                    table.ForeignKey(
                        name: "FK_ProductMarkets_Products_ProductId",
                        column: x => x.ProductId,
                        principalTable: "Products",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ProductMarkets_SupplierMarkets_MarketCode",
                        column: x => x.MarketCode,
                        principalTable: "SupplierMarkets",
                        principalColumn: "Code",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.InsertData(
                table: "SupplierCategories",
                columns: new[] { "Code", "NameEn", "NameVi", "SortOrder" },
                values: new object[] { "other", "Other agricultural products", "Nông sản khác", 9 });

            migrationBuilder.InsertData(
                table: "SupplierMarkets",
                columns: new[] { "Code", "NameEn", "NameVi", "SortOrder" },
                values: new object[] { "AU", "Australia", "Úc", 7 });

            migrationBuilder.CreateIndex(
                name: "IX_ProductImages_OwnerId",
                table: "ProductImages",
                column: "OwnerId");

            migrationBuilder.CreateIndex(
                name: "IX_ProductMarkets_MarketCode",
                table: "ProductMarkets",
                column: "MarketCode");

            migrationBuilder.CreateIndex(
                name: "IX_Products_CategoryCode",
                table: "Products",
                column: "CategoryCode");

            migrationBuilder.CreateIndex(
                name: "IX_Products_ImageId",
                table: "Products",
                column: "ImageId");

            migrationBuilder.CreateIndex(
                name: "IX_Products_SellerProfileId_OnboardingProductId",
                table: "Products",
                columns: new[] { "SellerProfileId", "OnboardingProductId" },
                unique: true,
                filter: "[OnboardingProductId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_Products_SellerProfileId_Status_CreatedAt",
                table: "Products",
                columns: new[] { "SellerProfileId", "Status", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Products_Status_CategoryCode_CreatedAt",
                table: "Products",
                columns: new[] { "Status", "CategoryCode", "CreatedAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ProductMarkets");

            migrationBuilder.DropTable(
                name: "Products");

            migrationBuilder.DropTable(
                name: "ProductImages");

            migrationBuilder.DeleteData(
                table: "SupplierCategories",
                keyColumn: "Code",
                keyValue: "other");

            migrationBuilder.DeleteData(
                table: "SupplierMarkets",
                keyColumn: "Code",
                keyValue: "AU");
        }
    }
}
