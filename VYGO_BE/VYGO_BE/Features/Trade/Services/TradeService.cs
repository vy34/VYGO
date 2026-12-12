using System.Data;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class TradeService(
    VygoDbContext db,
    IOnboardingService onboarding,
    IConfiguration config,
    TimeProvider clock,
    PurchaseRecommendations recommendations
) : ITradeService
{
    private DateTimeOffset Now => clock.GetUtcNow();

    private static void Require(bool value, string code, int status = 400)
    {
        if (!value)
            throw new TradeException(code, status);
    }

    private int FreeLimit => Math.Clamp(config.GetValue("Trade:FreeMonthlyRfqLimit", 3), 1, 100);
    private int MemberLimit =>
        Math.Max(FreeLimit, Math.Clamp(config.GetValue("Trade:MemberMonthlyRfqLimit", 30), 1, 1000));

    private static bool Active(MemberAccount? account, DateTimeOffset now) => account?.MemberUntil > now;

    private static DateTimeOffset MonthStart(DateTimeOffset now) => new(now.Year, now.Month, 1, 0, 0, 0, TimeSpan.Zero);

    private void Event(Guid owner, string action) =>
        db.MembershipEvents.Add(
            new()
            {
                OwnerId = owner,
                Action = action,
                CreatedAt = Now,
            }
        );

    private Task LockAccount(Guid owner, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync(
            $"""
            DECLARE @lockResult int;
            EXEC @lockResult = sys.sp_getapplock @Resource = {"vygo:trade:" + owner},
                @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 10000;
            IF @lockResult < 0 THROW 51001, 'Trade account is busy. Retry the same request.', 1;
            """,
            ct
        );

    private async Task Save(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new TradeException("REQUEST_CHANGED", 409);
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 or 1205 })
        {
            throw new TradeException("REQUEST_CHANGED", 409);
        }
    }
}
