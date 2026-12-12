using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace VYGO.Api.Shared.Persistence.Migrations;

[DbContext(typeof(VygoDbContext))]
[Migration("20261212080000_BackfillL3ApprovalNotices")]
public sealed class BackfillL3ApprovalNotices : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql(
            """
            INSERT INTO [MarketplaceNotice] ([Id], [UserId], [Title], [CreatedAt])
            SELECT NEWID(), a.[OwnerId], notice.[Title], e.[CreatedAt]
            FROM [L3Applications] a
            JOIN [L3Events] e ON e.[ApplicationId] = a.[Id] AND e.[Action] = N'Approve'
            CROSS APPLY (VALUES (CONCAT(N'L3Approved · ', LOWER(CONVERT(varchar(36), a.[Id]))))) notice([Title])
            WHERE a.[State] = N'Approved'
                AND e.[CreatedAt] > DATEADD(day, -30, SYSUTCDATETIME())
                AND NOT EXISTS (
                    SELECT 1 FROM [MarketplaceNotice] n
                    WHERE n.[UserId] = a.[OwnerId] AND n.[Title] = notice.[Title]
                );
            """
        );

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DELETE FROM [MarketplaceNotice] WHERE [Title] LIKE N'L3Approved · %';");
}
