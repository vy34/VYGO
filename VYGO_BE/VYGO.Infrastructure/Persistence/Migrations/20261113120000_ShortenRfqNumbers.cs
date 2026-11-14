using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace VYGO.Infrastructure.Persistence.Migrations;

public partial class ShortenRfqNumbers : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            ;WITH Numbered AS (
                SELECT [Id], ROW_NUMBER() OVER (PARTITION BY [BuyerId] ORDER BY [CreatedAt], [Id]) AS [ShortNumber]
                FROM [Rfqs]
            )
            UPDATE r SET
                [SubmittedAt] = CASE WHEN r.[Number] = N'' AND r.[Status] <> N'Draft' AND r.[SubmittedAt] IS NULL
                    THEN r.[CreatedAt] ELSE r.[SubmittedAt] END,
                [Number] = CONVERT(nvarchar(40), n.[ShortNumber])
            FROM [Rfqs] r INNER JOIN Numbered n ON n.[Id] = r.[Id];
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Keep assigned document numbers stable when downgrading; the previous schema accepts numeric strings.
    }
}
