using System.Globalization;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Services;

public sealed class CommissionCollectionService(
    VygoDbContext db,
    TimeProvider clock,
    ICommissionReminderSender sender,
    IConfiguration configuration,
    ILogger<CommissionCollectionService> logger
)
{
    private sealed class Debt
    {
        public Guid OrderId { get; init; }
        public Guid SellerId { get; init; }
        public string Number { get; init; } = "";
        public string Currency { get; init; } = "";
        public decimal Outstanding { get; init; }
        public bool Pending { get; init; }
        public DateTimeOffset CompletedAt { get; init; }
    }

    private IQueryable<Debt> Debts =>
        from order in db.Set<SalesDocument>().AsNoTracking()
        join account in db.Set<MarketplaceCommissionAccount>().AsNoTracking() on order.Id equals account.OrderId
        let paid = db.Set<MarketplaceCommissionReceipt>().Where(r => r.OrderId == order.Id).Sum(r => (decimal?)r.Amount)
        ?? 0
        where order.Kind == "Order" && order.CompletedAt != null && account.Charge > paid
        select new Debt
        {
            OrderId = order.Id,
            SellerId = order.OrganizationId,
            Number = order.Number,
            Currency = order.Currency,
            Outstanding = account.Charge - paid,
            Pending = db.Set<CommissionPayment>().Any(p => p.OrderId == order.Id && p.State == "Pending"),
            CompletedAt = order.CompletedAt!.Value,
        };

    // Day 1 begins at bilateral completion; day 8 begins exactly seven elapsed days later.
    private static int Day(DateTimeOffset completed, DateTimeOffset now) =>
        (int)Math.Floor((now - completed).TotalDays) + 1;

    private Task Lock(CancellationToken ct) =>
        db.Database.ExecuteSqlRawAsync(
            "DECLARE @r int; EXEC @r = sp_getapplock @Resource=N'VYGO:SalesWorkflow', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @r < 0 THROW 51001, 'Sales busy', 1;",
            ct
        );

    private Task<bool> IsAdmin(Guid actor, CancellationToken ct) =>
        (
            from grant in db.UserRoles
            join role in db.Roles on grant.RoleId equals role.Id
            where grant.UserId == actor && role.Name == "Admin"
            select grant
        ).AnyAsync(ct);

    public async Task<CommissionCollectionResponse> GetAsync(Guid actor, Guid seller, CancellationToken ct)
    {
        var admin = await IsAdmin(actor, ct);
        if (actor != seller && !admin)
            throw new TradeException("SALES_FORBIDDEN", 403);
        if (!await db.SellerProfiles.AnyAsync(p => p.OwnerUserId == seller, ct))
            throw new TradeException("SELLER_NOT_FOUND", 404);
        var restriction = await db.Set<SellerOrderRestriction>()
            .AsNoTracking()
            .SingleOrDefaultAsync(r => r.SellerId == seller, ct);
        var now = clock.GetUtcNow();
        var debts = await Debts
            .Where(d => d.SellerId == seller)
            .OrderBy(d => d.CompletedAt)
            .ThenBy(d => d.OrderId)
            .ToArrayAsync(ct);
        return new(
            seller,
            restriction?.Blocked ?? false,
            admin && debts.Any(d => !d.Pending && Day(d.CompletedAt, now) >= 8),
            restriction?.Reason ?? "",
            debts
                .Select(d => new CommissionDebtResponse(
                    d.OrderId,
                    d.Number,
                    d.Currency,
                    d.Outstanding,
                    Day(d.CompletedAt, now),
                    d.Pending,
                    d.CompletedAt
                ))
                .ToArray()
        );
    }

    public async Task<CommissionCollectionResponse> SetBlockedAsync(
        Guid admin,
        Guid seller,
        SellerOrderRestrictionRequest request,
        CancellationToken ct
    )
    {
        if (!await IsAdmin(admin, ct))
            throw new TradeException("MARKETPLACE_ADMIN_REQUIRED", 403);
        if (request.Reason.Trim().Length is < 3 or > 1000)
            throw new TradeException("REASON_REQUIRED", 400);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var status = await GetAsync(admin, seller, ct);
        if (status.Blocked != request.Blocked)
        {
            if (request.Blocked && !status.CanBlock)
                throw new TradeException("COMMISSION_RESTRICTION_NOT_ELIGIBLE", 409);
            var now = clock.GetUtcNow();
            var restriction = await db.Set<SellerOrderRestriction>()
                .SingleOrDefaultAsync(r => r.SellerId == seller, ct);
            if (restriction == null)
            {
                restriction = new() { SellerId = seller };
                db.Add(restriction);
            }
            restriction.Blocked = request.Blocked;
            restriction.ChangedBy = admin;
            restriction.Reason = request.Reason.Trim();
            restriction.UpdatedAt = now;
            db.Add(
                new SellerOrderRestrictionEvent
                {
                    SellerId = seller,
                    ActorId = admin,
                    Blocked = request.Blocked,
                    Reason = restriction.Reason,
                    CreatedAt = now,
                }
            );
            db.Add(
                new MarketplaceNotice
                {
                    UserId = seller,
                    CreatedAt = now,
                    Title = request.Blocked
                        ? "Tạm chặn nhận đơn mới do hoa hồng chưa thanh toán / New orders blocked due to unpaid commission"
                        : "Đã mở lại quyền nhận đơn mới / New orders enabled",
                }
            );
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return await GetAsync(admin, seller, ct);
    }

    public async Task<int> SendRemindersAsync(DateTimeOffset now, CancellationToken ct)
    {
        var count = 0;
        var ids = await Debts
            .Where(d => d.CompletedAt > now.AddDays(-7) && d.CompletedAt <= now)
            .Select(d => d.OrderId)
            .ToArrayAsync(ct);
        foreach (var id in ids)
        {
            try
            {
                await using (var tx = await db.Database.BeginTransactionAsync(ct))
                {
                    await Lock(ct);
                    var debt = await Debts.SingleOrDefaultAsync(d => d.OrderId == id, ct);
                    if (debt != null && !debt.Pending && Day(debt.CompletedAt, now) is >= 1 and <= 7)
                    {
                        var day = Day(debt.CompletedAt, now);
                        if (
                            !await db.Set<CommissionReminder>()
                                .AnyAsync(r => r.OrderId == id && r.CompletedAt == debt.CompletedAt && r.Day == day, ct)
                        )
                        {
                            var email = await db
                                .Users.Where(u => u.Id == debt.SellerId)
                                .Select(u => u.Email)
                                .SingleAsync(ct);
                            var amount = debt.Outstanding.ToString(
                                "N" + (debt.Currency == "VND" ? "0" : "2"),
                                CultureInfo.GetCultureInfo("vi-VN")
                            );
                            var text =
                                $"Nhắc thanh toán hoa hồng / Commission reminder · {debt.Number} · Ngày / Day {day}/7 · {amount} {debt.Currency}";
                            var website = configuration["CommissionEmail:WebsiteUrl"];
                            if (string.IsNullOrWhiteSpace(website))
                                website = configuration["AccountEmail:WebsiteUrl"];
                            var link =
                                Uri.TryCreate(website, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http"
                                    ? $"{website!.TrimEnd('/')}/seller/sales/{id}?tab=commission"
                                    : "";
                            db.Add(
                                new CommissionReminder
                                {
                                    OrderId = id,
                                    CompletedAt = debt.CompletedAt,
                                    Day = day,
                                    Email = email ?? "",
                                    CreatedAt = now,
                                    Message =
                                        $"{text}\n\nSố dư tại thời điểm nhắc phí / Balance recorded at {now:yyyy-MM-dd HH:mm} UTC. Xem số dư cập nhật tại đơn hàng / See the order for the latest balance.\nVui lòng thanh toán hoa hồng còn lại. Từ ngày thứ 8, quản trị viên có quyền tạm chặn nhận đơn mới.\nPlease pay the outstanding commission. From day 8, an administrator may block new orders.\n\n{link}",
                                }
                            );
                            db.Add(
                                new MarketplaceNotice
                                {
                                    UserId = debt.SellerId,
                                    DocumentId = id,
                                    Title = text[..Math.Min(200, text.Length)],
                                    CreatedAt = now,
                                }
                            );
                            await db.SaveChangesAsync(ct);
                            count++;
                        }
                    }
                    await tx.CommitAsync(ct);
                }
                await DeliverAsync(id, now, ct);
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception e)
            {
                logger.LogWarning(e, "Could not process commission reminder for order {OrderId}", id);
            }
            finally
            {
                db.ChangeTracker.Clear();
            }
        }
        return count;
    }

    private async Task DeliverAsync(Guid orderId, DateTimeOffset now, CancellationToken ct)
    {
        // Independent per-order lock prevents duplicate dispatches across worker instances.
        // Provider idempotency also covers a crash after acceptance but before EmailSentAt is saved.
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var resource = "VYGO:CommissionEmail:" + orderId.ToString("N");
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"DECLARE @r int; EXEC @r = sp_getapplock @Resource={resource}, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @r < 0 THROW 51001, 'Reminder busy', 1;",
            ct
        );
        var debt = await Debts.SingleOrDefaultAsync(d => d.OrderId == orderId, ct);
        if (debt == null || debt.Pending || Day(debt.CompletedAt, now) is < 1 or > 7)
        {
            await tx.CommitAsync(ct);
            return;
        }
        var day = Day(debt.CompletedAt, now);
        var reminder = await db.Set<CommissionReminder>()
            .SingleOrDefaultAsync(r => r.OrderId == orderId && r.CompletedAt == debt.CompletedAt && r.Day == day, ct);
        if (reminder == null || reminder.EmailSentAt != null || reminder.LastAttemptAt > now.AddMinutes(-15))
        {
            await tx.CommitAsync(ct);
            return;
        }
        reminder.LastAttemptAt = now;
        reminder.Attempts++;
        try
        {
            await sender.SendAsync(reminder, ct);
            reminder.EmailSentAt = now;
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception e)
        {
            logger.LogWarning(e, "Commission email delivery failed for reminder {ReminderId}", reminder.Id);
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }
}

public sealed class CommissionCollectionWorker(
    IServiceScopeFactory scopes,
    IConfiguration configuration,
    ILogger<CommissionCollectionWorker> logger
) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!configuration.GetValue("CommissionCollection:Enabled", true))
            return;
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(15));
        do
        {
            try
            {
                using var scope = scopes.CreateScope();
                await scope
                    .ServiceProvider.GetRequiredService<CommissionCollectionService>()
                    .SendRemindersAsync(
                        scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(),
                        stoppingToken
                    );
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception e)
            {
                logger.LogError(e, "Could not process commission reminders");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
