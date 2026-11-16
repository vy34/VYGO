using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations;

public partial class AllowRepeatedQuotationOrders : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(name: "IX_SalesDocument_DirectQuotationRootId", table: "SalesDocument");
        migrationBuilder.DropIndex(name: "IX_SalesSourceLink_DirectQuotationRootId", table: "SalesSourceLink");
        migrationBuilder.CreateIndex(name: "IX_SalesDocument_DirectQuotationRootId", table: "SalesDocument", column: "DirectQuotationRootId");
        migrationBuilder.CreateIndex(name: "IX_SalesSourceLink_DirectQuotationRootId", table: "SalesSourceLink", column: "DirectQuotationRootId");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Reverting requires resolving repeated orders first; never delete existing orders.
        migrationBuilder.DropIndex(name: "IX_SalesDocument_DirectQuotationRootId", table: "SalesDocument");
        migrationBuilder.DropIndex(name: "IX_SalesSourceLink_DirectQuotationRootId", table: "SalesSourceLink");
        migrationBuilder.CreateIndex(name: "IX_SalesDocument_DirectQuotationRootId", table: "SalesDocument", column: "DirectQuotationRootId",
            unique: true, filter: "[DirectQuotationRootId] IS NOT NULL AND [State] <> N'Cancelled'");
        migrationBuilder.CreateIndex(name: "IX_SalesSourceLink_DirectQuotationRootId", table: "SalesSourceLink", column: "DirectQuotationRootId",
            unique: true, filter: "[DirectQuotationRootId] IS NOT NULL AND [Active] = 1");
    }
}
