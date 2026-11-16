using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace VYGO.Infrastructure.Persistence.Migrations;

[DbContext(typeof(VygoDbContext))]
[Migration("20261116030000_BackfillCommissionPaymentNotices")]
public sealed class BackfillCommissionPaymentNotices : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            INSERT INTO [MarketplaceNotice] ([Id], [UserId], [DocumentId], [Title], [CreatedAt], [ReadAt], [RfqId], [ConversationId])
            SELECT NEWID(), admins.[UserId], payment.[OrderId],
                LEFT(N'Yêu cầu xác nhận thanh toán hoa hồng / Commission payment awaiting confirmation · ' + orders.[Number], 200),
                TODATETIMEOFFSET(SYSUTCDATETIME(), '+00:00'), NULL, NULL, NULL
            FROM [CommissionPayment] payment
            INNER JOIN [SalesDocument] orders ON orders.[Id] = payment.[OrderId]
            CROSS JOIN (
                SELECT DISTINCT grants.[UserId]
                FROM [AspNetUserRoles] grants
                INNER JOIN [AspNetRoles] roles ON roles.[Id] = grants.[RoleId]
                WHERE roles.[Name] = N'Admin'
            ) admins
            WHERE payment.[State] = N'Pending'
                AND NOT EXISTS (
                    SELECT 1 FROM [MarketplaceNotice] notice
                    WHERE notice.[UserId] = admins.[UserId] AND notice.[DocumentId] = payment.[OrderId]
                        AND notice.[Title] LIKE N'Yêu cầu xác nhận thanh toán hoa hồng / Commission payment awaiting confirmation%'
                        AND notice.[CreatedAt] >= payment.[CreatedAt]
                );
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Notification history and read state are retained when rolling back this data repair.
    }
}
