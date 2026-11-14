using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class TrackSalesDocumentSources : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "SalesSourceLink",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DocumentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SourceId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DirectQuotationRootId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Active = table.Column<bool>(type: "bit", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SalesSourceLink", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SalesSourceLink_SalesDocument_DocumentId",
                        column: x => x.DocumentId,
                        principalTable: "SalesDocument",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_SalesSourceLink_SalesDocument_SourceId",
                        column: x => x.SourceId,
                        principalTable: "SalesDocument",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_SalesSourceLink_DirectQuotationRootId",
                table: "SalesSourceLink",
                column: "DirectQuotationRootId",
                unique: true,
                filter: "[DirectQuotationRootId] IS NOT NULL AND [Active] = 1");

            migrationBuilder.CreateIndex(
                name: "IX_SalesSourceLink_DocumentId_SourceId",
                table: "SalesSourceLink",
                columns: new[] { "DocumentId", "SourceId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_SalesSourceLink_SourceId",
                table: "SalesSourceLink",
                column: "SourceId");
            migrationBuilder.Sql("""
                INSERT INTO [SalesSourceLink] ([Id], [DocumentId], [SourceId], [DirectQuotationRootId], [Active])
                SELECT NEWID(), d.[Id], d.[SourceId],
                    CASE WHEN d.[Kind] = N'Order' AND s.[Kind] = N'Quotation' THEN s.[RootId] ELSE NULL END,
                    CASE WHEN d.[State] = N'Cancelled' THEN CAST(0 AS bit) ELSE CAST(1 AS bit) END
                FROM [SalesDocument] d JOIN [SalesDocument] s ON d.[SourceId] = s.[Id];
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SalesSourceLink");
        }
    }
}
