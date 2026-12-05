using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService : IMarketplaceOperations
{
    public async Task<IReadOnlyList<MarketplaceSellerResponse>> SellersAsync(
        Guid admin,
        string? search,
        CancellationToken ct
    )
    {
        await RequireMarketplaceAdmin(admin, ct);
        Need((search?.Length ?? 0) <= 200, "FILTER_INVALID", 400);
        var q = db.SellerProfiles.AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var value = search.Trim();
            q = q.Where(x => x.DisplayName.Contains(value));
        }
        return await q.OrderBy(x => x.DisplayName)
            .ThenBy(x => x.Id)
            .Take(100)
            .Select(x => new MarketplaceSellerResponse(x.OwnerUserId, x.DisplayName))
            .ToArrayAsync(ct);
    }

    private void Notice(Guid user, Guid? document, string title) =>
        db.Add(
            new MarketplaceNotice
            {
                UserId = user,
                DocumentId = document,
                Title = title[..Math.Min(200, title.Length)],
                CreatedAt = Now,
            }
        );

    public async Task<MarketplaceSettingsResponse> SettingsAsync(
        Guid actor,
        Guid org,
        bool? requireApproval,
        CancellationToken ct
    )
    {
        Need(await Role(actor, org, ct) != null, "SALES_FORBIDDEN", 403);
        if (requireApproval != null)
        {
            Need(actor == org, "SALES_FORBIDDEN", 403);
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await Lock(ct);
            var row = await db.Set<MarketplaceSalesSettings>().SingleOrDefaultAsync(x => x.OrganizationId == org, ct);
            if (row == null)
            {
                row = new() { OrganizationId = org };
                db.Add(row);
            }
            row.RequireApproval = false;
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }
        return new(org, await RequiresApproval(org, ct));
    }

    public async Task<IReadOnlyList<MarketplaceNoticeResponse>> NoticesAsync(
        Guid actor,
        Guid? markRead,
        CancellationToken ct
    )
    {
        var cutoff = Now.AddDays(-30);
        if (markRead != null)
        {
            var item = await db.Set<MarketplaceNotice>()
                .SingleOrDefaultAsync(x => x.Id == markRead && x.UserId == actor && x.CreatedAt > cutoff, ct);
            Need(item != null, "NOTICE_NOT_FOUND", 404);
            item!.ReadAt ??= Now;
            await db.SaveChangesAsync(ct);
        }
        return await db.Set<MarketplaceNotice>()
            .AsNoTracking()
            .Where(x => x.UserId == actor && x.CreatedAt > cutoff)
            .OrderByDescending(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .Select(x => new MarketplaceNoticeResponse(x.Id, x.DocumentId, x.Title, x.CreatedAt, x.ReadAt)
            {
                RfqId = x.RfqId,
                ConversationId = x.ConversationId,
                SourcingRequestId = x.SourcingRequestId,
                CalendarEventId = x.CalendarEventId,
                CalendarOn = x.CalendarOn,
                CalendarStartsAt = x.CalendarStartsAt,
                IsBuyer =
                    db.Set<SalesDocument>().Any(d => d.Id == x.DocumentId && d.BuyerId == actor)
                    || db.Rfqs.Any(r => r.Id == x.RfqId && r.BuyerId == actor)
                    || db.Set<SupplierConversation>().Any(c => c.Id == x.ConversationId && c.BuyerId == actor)
                    || db.Set<SourcingRequest>().Any(r => r.Id == x.SourcingRequestId && r.BuyerId == actor),
            })
            .ToArrayAsync(ct);
    }

    public async Task<IReadOnlyList<MarketplaceNoticeResponse>> ReadAllNoticesAsync(Guid actor, CancellationToken ct)
    {
        var now = Now;
        var cutoff = now.AddDays(-30);
        await db.Set<MarketplaceNotice>()
            .Where(x => x.UserId == actor && x.CreatedAt > cutoff && x.ReadAt == null)
            .ExecuteUpdateAsync(update => update.SetProperty(x => x.ReadAt, now), ct);
        return await NoticesAsync(actor, null, ct);
    }

    public async Task<IReadOnlyList<MarketplaceNoticeResponse>> DeleteNoticeAsync(
        Guid actor,
        Guid id,
        CancellationToken ct
    )
    {
        var deleted = await db.Set<MarketplaceNotice>()
            .Where(x => x.Id == id && x.UserId == actor)
            .ExecuteDeleteAsync(ct);
        Need(deleted != 0, "NOTICE_NOT_FOUND", 404);
        return await NoticesAsync(actor, null, ct);
    }

    private async Task<FeeStatementResponse> StatementResponse(MarketplaceFeeStatement row, CancellationToken ct)
    {
        var lines = JsonSerializer.Deserialize<FeeStatementLine[]>(row.SnapshotJson) ?? [];
        var ids = lines.Select(x => x.OrderId).ToArray();
        decimal dueNow = 0;
        foreach (
            var account in await (
                from a in db.Set<MarketplaceCommissionAccount>()
                join o in db.Set<SalesDocument>() on a.OrderId equals o.Id
                where ids.Contains(a.OrderId) && o.CompletedAt != null
                select a
            ).ToArrayAsync(ct)
        )
        {
            var paid = await db.Set<MarketplaceCommissionReceipt>()
                .Where(x => x.OrderId == account.OrderId)
                .SumAsync(x => x.Amount, ct);
            dueNow += Math.Max(0, account.Charge - paid);
        }
        return new(
            row.Id,
            row.SellerId,
            row.Currency,
            row.PeriodFrom,
            row.PeriodTo,
            row.DueOn,
            row.CreatedAt,
            row.RemindedAt,
            lines,
            lines.Sum(x => x.Due),
            dueNow
        );
    }

    public async Task<IReadOnlyList<FeeStatementResponse>> StatementsAsync(
        Guid actor,
        Guid seller,
        CancellationToken ct
    )
    {
        if (actor != seller)
            await RequireMarketplaceAdmin(actor, ct);
        var rows = await db.Set<MarketplaceFeeStatement>()
            .Where(x => x.SellerId == seller)
            .OrderByDescending(x => x.CreatedAt)
            .Take(100)
            .ToArrayAsync(ct);
        var result = new List<FeeStatementResponse>();
        foreach (var r in rows)
            result.Add(await StatementResponse(r, ct));
        return result;
    }

    public async Task<FeeStatementResponse> CreateStatementAsync(
        Guid admin,
        FeeStatementRequest r,
        CancellationToken ct
    )
    {
        await RequireMarketplaceAdmin(admin, ct);
        Need(
            r.RequestKey != Guid.Empty
                && r.PeriodFrom <= r.PeriodTo
                && r.PeriodTo <= DateOnly.FromDateTime(Now.UtcDateTime)
                && r.DueOn >= r.PeriodTo
                && r.Currency is "VND" or "USD" or "EUR",
            "STATEMENT_PERIOD_INVALID",
            400
        );
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var fingerprint = Fingerprint(r);
        var previous = await db.Set<MarketplaceFeeStatement>()
            .SingleOrDefaultAsync(x => x.CreatedBy == admin && x.RequestKey == r.RequestKey, ct);
        if (previous != null)
        {
            Need(previous.Fingerprint == fingerprint, "REQUEST_KEY_REUSED");
            return await StatementResponse(previous, ct);
        }
        Need(await db.SellerProfiles.AnyAsync(x => x.OwnerUserId == r.SellerId, ct), "SELLER_NOT_FOUND", 404);
        var from = new DateTimeOffset(r.PeriodFrom.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var until = new DateTimeOffset(r.PeriodTo.AddDays(1).ToDateTime(TimeOnly.MinValue), TimeSpan.Zero);
        var accounts = await (
            from a in db.Set<MarketplaceCommissionAccount>()
            join o in db.Set<SalesDocument>() on a.OrderId equals o.Id
            where o.OrganizationId == r.SellerId && o.Currency == r.Currency
            select new
            {
                Account = a,
                Order = o,
                o.Number,
            }
        ).ToArrayAsync(ct);
        foreach (var a in accounts)
            await SyncCommissionAccount(
                a.Order,
                a.Account,
                "Đối soát phí theo đơn hoàn tất / Completed-order commission reconciliation",
                ct
            );
        await db.SaveChangesAsync(ct);
        var lines = new List<FeeStatementLine>();
        foreach (var a in accounts)
        {
            var entries = await db.Set<MarketplaceCommissionEntry>()
                .Where(x => x.OrderId == a.Account.OrderId && x.CreatedAt < until)
                .ToArrayAsync(ct);
            var opening = entries.Where(x => x.CreatedAt < from).Sum(x => x.ChargeChange);
            var period = entries.Where(x => x.CreatedAt >= from).Sum(x => x.ChargeChange);
            var paid = await db.Set<MarketplaceCommissionReceipt>()
                .Where(x => x.OrderId == a.Account.OrderId && x.CreatedAt < until)
                .SumAsync(x => x.Amount, ct);
            if (entries.Length == 0 && paid == 0)
                continue;
            lines.Add(
                new(
                    a.Account.OrderId,
                    a.Number,
                    opening,
                    period,
                    opening + period,
                    paid,
                    Math.Max(0, opening + period - paid),
                    Math.Max(0, paid - opening - period)
                )
            );
        }
        var row = new MarketplaceFeeStatement
        {
            SellerId = r.SellerId,
            Currency = r.Currency,
            PeriodFrom = r.PeriodFrom,
            PeriodTo = r.PeriodTo,
            DueOn = r.DueOn,
            RequestKey = r.RequestKey,
            Fingerprint = fingerprint,
            CreatedBy = admin,
            CreatedAt = Now,
            SnapshotJson = JsonSerializer.Serialize(lines),
        };
        db.Add(row);
        Notice(r.SellerId, null, "Đối soát phí sàn / Commission statement · " + r.PeriodTo);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await StatementResponse(row, ct);
    }

    public async Task<FeeStatementResponse> RemindStatementAsync(Guid admin, Guid id, CancellationToken ct)
    {
        await RequireMarketplaceAdmin(admin, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var row = await db.Set<MarketplaceFeeStatement>().SingleOrDefaultAsync(x => x.Id == id, ct);
        Need(row != null, "STATEMENT_NOT_FOUND", 404);
        var response = await StatementResponse(row!, ct);
        Need(response.OutstandingNow > 0, "STATEMENT_SETTLED");
        if (row!.RemindedAt == null || row.RemindedAt < Now.AddHours(-24))
        {
            Notice(row.SellerId, null, "Nhắc phí sàn / Commission reminder · " + row.DueOn);
            row.RemindedAt = Now;
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return await StatementResponse(row, ct);
    }
}
