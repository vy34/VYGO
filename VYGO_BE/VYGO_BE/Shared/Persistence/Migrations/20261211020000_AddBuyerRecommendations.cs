using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace VYGO.Api.Shared.Persistence.Migrations;

[DbContext(typeof(VygoDbContext))]
[Migration("20261211020000_AddBuyerRecommendations")]
public sealed class AddBuyerRecommendations : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "AllowsBuyerRecommendations", table: "AspNetUsers", type: "bit", nullable: false, defaultValue: false
        );
        migrationBuilder.AddColumn<bool>(
            name: "StartedFromBuyerRecommendation", table: "SupplierConversation", type: "bit", nullable: false, defaultValue: false
        );
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "StartedFromBuyerRecommendation", table: "SupplierConversation");
        migrationBuilder.DropColumn(name: "AllowsBuyerRecommendations", table: "AspNetUsers");
    }
}
