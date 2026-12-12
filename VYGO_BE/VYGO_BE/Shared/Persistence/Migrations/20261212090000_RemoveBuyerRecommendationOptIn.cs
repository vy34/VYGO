using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace VYGO.Api.Shared.Persistence.Migrations;

/// <summary>Every buyer can now be suggested to sellers; the per-buyer opt-in is gone.</summary>
[DbContext(typeof(VygoDbContext))]
[Migration("20261212090000_RemoveBuyerRecommendationOptIn")]
public sealed class RemoveBuyerRecommendationOptIn : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "AllowsBuyerRecommendations", table: "AspNetUsers");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<bool>(
            name: "AllowsBuyerRecommendations", table: "AspNetUsers", type: "bit", nullable: false, defaultValue: true
        );
    }
}
