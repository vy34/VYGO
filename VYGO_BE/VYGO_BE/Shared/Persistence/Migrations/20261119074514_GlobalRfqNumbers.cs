using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Api.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class GlobalRfqNumbers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Serialize with both RFQ creation paths until the unique index is installed.
            migrationBuilder.Sql("""
                DECLARE @lockResult int;
                EXEC @lockResult = sys.sp_getapplock @Resource=N'VYGO:SalesWorkflow',
                    @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000;
                IF @lockResult < 0 THROW 51001, 'Workflow busy', 1;
                """);

            migrationBuilder.DropIndex(
                name: "IX_Rfqs_BuyerId_Number",
                table: "Rfqs");

            // Keep the earliest occurrence of each number and all existing document links.
            migrationBuilder.Sql("""
                DECLARE @maximum bigint = (SELECT COALESCE(MAX(TRY_CONVERT(bigint, [Number])), 0) FROM [Rfqs]);
                ;WITH Ranked AS (
                    SELECT [Id], [CreatedAt], ROW_NUMBER() OVER (PARTITION BY [Number] ORDER BY [CreatedAt], [Id]) AS [Occurrence]
                    FROM [Rfqs] WHERE [Number] <> N''
                ), Duplicates AS (
                    SELECT [Id], ROW_NUMBER() OVER (ORDER BY [CreatedAt], [Id]) AS [Offset]
                    FROM Ranked WHERE [Occurrence] > 1
                )
                UPDATE r SET [Number] = CONVERT(nvarchar(40), @maximum + d.[Offset])
                FROM [Rfqs] r INNER JOIN Duplicates d ON d.[Id] = r.[Id];
                """);

            migrationBuilder.CreateIndex(
                name: "IX_Rfqs_Number",
                table: "Rfqs",
                column: "Number",
                unique: true,
                filter: "[Number] <> N''");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Rfqs_Number",
                table: "Rfqs");

            migrationBuilder.CreateIndex(
                name: "IX_Rfqs_BuyerId_Number",
                table: "Rfqs",
                columns: new[] { "BuyerId", "Number" },
                unique: true,
                filter: "[Number] <> N''");
        }
    }
}
