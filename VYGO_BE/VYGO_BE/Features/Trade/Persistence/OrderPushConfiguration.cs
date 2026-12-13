using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Persistence;

public static class OrderPushConfiguration
{
    public static void ConfigureOrderPush(this ModelBuilder builder)
    {
        builder.Entity<OrderPushDevice>(device =>
        {
            device.HasKey(x => x.Token);
            device.Property(x => x.Token).HasMaxLength(512).IsUnicode(false).UseCollation("Latin1_General_100_BIN2");
            device.Property(x => x.RegisteredAt).HasDefaultValueSql("SYSUTCDATETIME()");
            device.Property(x => x.Locale).HasMaxLength(2).IsUnicode(false).HasDefaultValue("vi");
            device.HasOne<AuthSession>().WithMany().HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Cascade);
        });
        builder.Entity<OrderPush>(push =>
        {
            push.HasKey(x => x.Id);
            push.HasIndex(x => new { x.CompletedAt, x.NextAttemptAt });
        });
    }
}
