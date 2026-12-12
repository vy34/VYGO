using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace VYGO.Api.Shared.Persistence.Migrations;

[DbContext(typeof(VygoDbContext))]
[Migration("20261212100000_SendProductEmailsOnPublication")]
public sealed class SendProductEmailsOnPublication : Migration
{
    private const string IndexName = "IX_ProductEmailDigest_BuyerId_Day";
    private const string TableName = "ProductEmailDigest";

    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(name: IndexName, table: TableName);
        migrationBuilder.CreateIndex(name: IndexName, table: TableName, columns: ["BuyerId", "Day"]);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(name: IndexName, table: TableName);
        migrationBuilder.CreateIndex(name: IndexName, table: TableName, columns: ["BuyerId", "Day"], unique: true);
    }
}
