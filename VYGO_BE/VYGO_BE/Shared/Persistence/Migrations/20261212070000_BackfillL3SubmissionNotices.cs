using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace VYGO.Api.Shared.Persistence.Migrations;

[DbContext(typeof(VygoDbContext))]
[Migration("20261212070000_BackfillL3SubmissionNotices")]
public sealed class BackfillL3SubmissionNotices : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql(
            """
            INSERT INTO [MarketplaceNotice] ([Id], [UserId], [Title], [CreatedAt])
            SELECT NEWID(), ur.[UserId], LEFT(CONCAT(N'L3Submitted · ', p.[DisplayName]), 200), SYSUTCDATETIME()
            FROM [L3Applications] a
            JOIN [SellerProfiles] p ON p.[Id] = a.[SellerProfileId]
            JOIN [AspNetUserRoles] ur ON ur.[UserId] <> a.[OwnerId]
            JOIN [AspNetRoles] r ON r.[Id] = ur.[RoleId] AND r.[Name] = N'Admin'
            WHERE a.[State] = N'Submitted'
                AND EXISTS (
                    SELECT 1 FROM [AspNetUserClaims] c
                    WHERE c.[UserId] = ur.[UserId]
                        AND c.[ClaimType] = N'permission' AND c.[ClaimValue] = N'l3.review'
                );
            """
        );

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql("DELETE FROM [MarketplaceNotice] WHERE [Title] LIKE N'L3Submitted · %';");
}
