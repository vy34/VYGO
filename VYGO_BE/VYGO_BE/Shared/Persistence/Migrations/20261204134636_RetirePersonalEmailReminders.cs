using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace VYGO.Api.Shared.Persistence.Migrations;

[DbContext(typeof(VygoDbContext))]
[Migration("20261204134636_RetirePersonalEmailReminders")]
public sealed class RetirePersonalEmailReminders : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            UPDATE [ScheduledReminder]
            SET [Status] = N'Cancelled', [PayloadJson] = NULL, [Recipient] = NULL
            WHERE [AutomaticKey] IS NULL AND [Status] IN (N'Scheduled', N'Retrying');
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        // Rolling back does not requeue previously cancelled mail.
    }
}
