using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSellerProfiles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "SellerProfiles",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OwnerUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DisplayName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    SellerType = table.Column<int>(type: "int", nullable: false),
                    Province = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    DescriptionVi = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    DescriptionEn = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    MonthlyCapacityTons = table.Column<decimal>(type: "decimal(18,3)", precision: 18, scale: 3, nullable: true),
                    TrustLevel = table.Column<int>(type: "int", nullable: false),
                    VerifiedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    Status = table.Column<int>(type: "int", nullable: false),
                    SearchText = table.Column<string>(type: "nvarchar(max)", maxLength: 5000, nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SellerProfiles", x => x.Id);
                    table.CheckConstraint("CK_SellerProfiles_Capacity", "[MonthlyCapacityTons] IS NULL OR [MonthlyCapacityTons] > 0");
                    table.CheckConstraint("CK_SellerProfiles_Trust", "[TrustLevel] BETWEEN 0 AND 3 AND ([TrustLevel] = 0 OR [VerifiedAt] IS NOT NULL)");
                    table.ForeignKey(
                        name: "FK_SellerProfiles_AspNetUsers_OwnerUserId",
                        column: x => x.OwnerUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SupplierCategories",
                columns: table => new
                {
                    Code = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    NameVi = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    NameEn = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SupplierCategories", x => x.Code);
                });

            migrationBuilder.CreateTable(
                name: "SupplierMarkets",
                columns: table => new
                {
                    Code = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    NameVi = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    NameEn = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    SortOrder = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SupplierMarkets", x => x.Code);
                });

            migrationBuilder.CreateTable(
                name: "SellerCategory",
                columns: table => new
                {
                    SellerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CategoryCode = table.Column<string>(type: "nvarchar(30)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SellerCategory", x => new { x.SellerId, x.CategoryCode });
                    table.ForeignKey(
                        name: "FK_SellerCategory_SellerProfiles_SellerId",
                        column: x => x.SellerId,
                        principalTable: "SellerProfiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SellerCategory_SupplierCategories_CategoryCode",
                        column: x => x.CategoryCode,
                        principalTable: "SupplierCategories",
                        principalColumn: "Code",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "SellerMarket",
                columns: table => new
                {
                    SellerId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    MarketCode = table.Column<string>(type: "nvarchar(10)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SellerMarket", x => new { x.SellerId, x.MarketCode });
                    table.ForeignKey(
                        name: "FK_SellerMarket_SellerProfiles_SellerId",
                        column: x => x.SellerId,
                        principalTable: "SellerProfiles",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SellerMarket_SupplierMarkets_MarketCode",
                        column: x => x.MarketCode,
                        principalTable: "SupplierMarkets",
                        principalColumn: "Code",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.InsertData(
                table: "SupplierCategories",
                columns: new[] { "Code", "NameEn", "NameVi", "SortOrder" },
                values: new object[,]
                {
                    { "cashew", "Cashew", "Hạt điều", 2 },
                    { "coffee", "Coffee", "Cà phê", 1 },
                    { "fruit", "Fruit", "Trái cây", 5 },
                    { "pepper", "Pepper", "Hạt tiêu", 3 },
                    { "processed", "Processed food", "Thực phẩm chế biến", 8 },
                    { "rice", "Rice", "Gạo", 4 },
                    { "seafood", "Seafood", "Thủy sản", 7 },
                    { "vegetables", "Vegetables", "Rau củ", 6 }
                });

            migrationBuilder.InsertData(
                table: "SupplierMarkets",
                columns: new[] { "Code", "NameEn", "NameVi", "SortOrder" },
                values: new object[,]
                {
                    { "CN", "China", "Trung Quốc", 6 },
                    { "EU", "European Union (EU)", "Liên minh châu Âu (EU)", 2 },
                    { "JP", "Japan", "Nhật Bản", 4 },
                    { "KR", "South Korea", "Hàn Quốc", 5 },
                    { "US", "United States", "Hoa Kỳ", 3 },
                    { "VN", "Vietnam", "Việt Nam", 1 }
                });

            migrationBuilder.CreateIndex(
                name: "IX_SellerCategory_CategoryCode",
                table: "SellerCategory",
                column: "CategoryCode");

            migrationBuilder.CreateIndex(
                name: "IX_SellerMarket_MarketCode",
                table: "SellerMarket",
                column: "MarketCode");

            migrationBuilder.CreateIndex(
                name: "IX_SellerProfiles_OwnerUserId",
                table: "SellerProfiles",
                column: "OwnerUserId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SellerProfiles_Status_TrustLevel_DisplayName",
                table: "SellerProfiles",
                columns: new[] { "Status", "TrustLevel", "DisplayName" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SellerCategory");

            migrationBuilder.DropTable(
                name: "SellerMarket");

            migrationBuilder.DropTable(
                name: "SupplierCategories");

            migrationBuilder.DropTable(
                name: "SellerProfiles");

            migrationBuilder.DropTable(
                name: "SupplierMarkets");
        }
    }
}
