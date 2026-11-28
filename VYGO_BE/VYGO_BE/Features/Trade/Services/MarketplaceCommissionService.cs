using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private static CommissionPolicyResponse PolicyResponse(MarketplaceCommissionPolicy p) =>
        new(p.Id, p.SellerId, p.Rate, p.Terms, p.CreatedAt, p.AcceptedAt);

    private async Task CommissionAccess(Guid actor, SalesDocument order, CancellationToken ct)
    {
        if (actor != order.OrganizationId)
            await RequireMarketplaceAdmin(actor, ct);
    }

    public async Task<IReadOnlyList<CommissionPolicyResponse>> PoliciesAsync(
        Guid actor,
        Guid seller,
        CancellationToken ct
    )
    {
        if (actor != seller)
            await RequireMarketplaceAdmin(actor, ct);
        return (
            await db.Set<MarketplaceCommissionPolicy>()
                .Where(x => x.SellerId == seller)
                .OrderByDescending(x => x.CreatedAt)
                .ToArrayAsync(ct)
        )
            .Select(PolicyResponse)
            .ToArray();
    }

    public async Task<CommissionPolicyResponse> ProposePolicyAsync(
        Guid admin,
        CommissionPolicyRequest r,
        CancellationToken ct
    )
    {
        await RequireMarketplaceAdmin(admin, ct);
        Need(
            r.Rate is >= 0 and <= 100
                && decimal.Round(r.Rate.Value, 6) == r.Rate
                && r.Terms.Trim().Length is >= 3 and <= 3000,
            "COMMISSION_POLICY_INVALID",
            400
        );
        Need(await db.SellerProfiles.AnyAsync(x => x.OwnerUserId == r.SellerId, ct), "SELLER_NOT_FOUND", 404);
        var item = new MarketplaceCommissionPolicy
        {
            SellerId = r.SellerId,
            Rate = r.Rate!.Value,
            Terms = r.Terms.Trim(),
            CreatedBy = admin,
            CreatedAt = Now,
        };
        db.Add(item);
        Notice(r.SellerId, null, "Chính sách phí sàn / Commission policy · " + r.Rate + "%");
        await db.SaveChangesAsync(ct);
        return PolicyResponse(item);
    }

    public async Task<CommissionPolicyResponse> AcceptPolicyAsync(Guid seller, Guid policy, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var item = await db.Set<MarketplaceCommissionPolicy>()
            .SingleOrDefaultAsync(x => x.Id == policy && x.SellerId == seller, ct);
        Need(item != null, "COMMISSION_POLICY_NOT_FOUND", 404);
        item!.AcceptedAt ??= Now;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return PolicyResponse(item);
    }

    private async Task SnapshotCommission(SalesDocument order, CancellationToken ct)
    {
        if (
            order.Kind != "Order"
            || await db.Set<MarketplaceCommissionAccount>().AnyAsync(x => x.OrderId == order.Id, ct)
        )
            return;
        var policy = await db.Set<MarketplaceCommissionPolicy>()
            .Where(x => x.SellerId == order.OrganizationId && x.AcceptedAt != null)
            .OrderByDescending(x => x.CreatedAt)
            .FirstOrDefaultAsync(ct);
        if (policy != null)
            db.Add(
                new MarketplaceCommissionAccount
                {
                    OrderId = order.Id,
                    PolicyId = policy.Id,
                    Rate = policy.Rate,
                    UpdatedAt = Now,
                }
            );
    }

    private async Task<decimal> CollectedForOrder(SalesDocument order, CancellationToken ct)
    {
        return (await OrderMoney(order, ct)).NetReceived;
    }

    private async Task SyncCommissionAccount(
        SalesDocument order,
        MarketplaceCommissionAccount account,
        string reason,
        CancellationToken ct
    )
    {
        var actual = order.CompletedAt == null ? 0 : await CollectedForOrder(order, ct);
        var fee = Math.Round(
            actual * account.Rate / 100,
            order.Currency == "VND" ? 0 : 2,
            MidpointRounding.AwayFromZero
        );
        if (account.CollectedBase == actual && account.Charge == fee)
            return;
        db.Add(
            new MarketplaceCommissionEntry
            {
                OrderId = order.Id,
                BaseChange = actual - account.CollectedBase,
                ChargeChange = fee - account.Charge,
                Reason = reason,
                CreatedAt = Now,
            }
        );
        account.CollectedBase = actual;
        account.Charge = fee;
        account.UpdatedAt = Now;
    }

    private async Task SyncCommissions(SalesDocument changed, CancellationToken ct)
    {
        var accounts = await (
            from account in db.Set<MarketplaceCommissionAccount>()
            join o in db.Set<SalesDocument>() on account.OrderId equals o.Id
            where
                o.OrganizationId == changed.OrganizationId
                && o.BuyerId == changed.BuyerId
                && o.Currency == changed.Currency
            select account
        ).ToArrayAsync(ct);
        foreach (var account in accounts)
        {
            var order = await Full.SingleAsync(x => x.Id == account.OrderId, ct);
            await SyncCommissionAccount(order, account, $"{changed.Kind} {changed.Number} / {changed.Id}", ct);
        }
    }

    public async Task<CommissionResponse> CommissionAsync(Guid actor, Guid id, CancellationToken ct)
    {
        await using var tx =
            db.Database.CurrentTransaction == null ? await db.Database.BeginTransactionAsync(ct) : null;
        if (tx != null)
            await Lock(ct);
        var order = await Full.SingleOrDefaultAsync(x => x.Id == id && x.Kind == "Order", ct);
        Need(order != null, "SALES_NOT_FOUND", 404);
        await CommissionAccess(actor, order!, ct);
        var account = await db.Set<MarketplaceCommissionAccount>().SingleOrDefaultAsync(x => x.OrderId == id, ct);
        if (account != null)
        {
            await SyncCommissionAccount(
                order!,
                account,
                order!.CompletedAt == null
                    ? "Chưa hoàn tất đơn: chưa phát sinh hoa hồng / Commission deferred until order completion"
                    : $"Order {order.Number}",
                ct
            );
            await db.SaveChangesAsync(ct);
        }
        var entries = await db.Set<MarketplaceCommissionEntry>()
            .Where(x => x.OrderId == id)
            .OrderBy(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .Select(x => new CommissionEntryResponse(x.BaseChange, x.ChargeChange, x.Reason, x.CreatedAt))
            .ToArrayAsync(ct);
        var receipts = await db.Set<MarketplaceCommissionReceipt>()
            .Where(x => x.OrderId == id)
            .OrderBy(x => x.CreatedAt)
            .Select(x => new CommissionReceiptResponse(x.Amount, x.Reference, x.Issuer, x.CreatedAt))
            .ToArrayAsync(ct);
        var paid = receipts.Sum(x => x.Amount);
        var charge = account?.Charge ?? 0;
        var result = new CommissionResponse(
            id,
            order!.Currency,
            account?.Rate,
            await CollectedForOrder(order, ct),
            charge,
            paid,
            Math.Max(0, charge - paid),
            Math.Max(0, paid - charge),
            entries,
            receipts
        )
        {
            OrderCompleted = order.CompletedAt != null,
        };
        if (tx != null)
            await tx.CommitAsync(ct);
        return result;
    }

    public async Task<CommissionResponse> AdoptPolicyAsync(Guid seller, Guid id, Guid key, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var payload = new { commissionAdopt = id };
        var replay = await Replay(seller, key, payload, ct);
        if (replay != null)
            return await CommissionAsync(seller, id, ct);
        var order = await Full.SingleOrDefaultAsync(
            x => x.Id == id && x.Kind == "Order" && x.OrganizationId == seller,
            ct
        );
        Need(order != null, "SALES_NOT_FOUND", 404);
        Need(
            !await db.Set<MarketplaceCommissionAccount>().AnyAsync(x => x.OrderId == id, ct),
            "COMMISSION_RATE_LOCKED"
        );
        await SnapshotCommission(order!, ct);
        await db.SaveChangesAsync(ct);
        Need(
            await db.Set<MarketplaceCommissionAccount>().AnyAsync(x => x.OrderId == id, ct),
            "COMMISSION_POLICY_REQUIRED"
        );
        Event(
            order!,
            seller,
            "CommissionPolicyAccepted",
            "Seller xác nhận áp dụng chính sách hoa hồng cho đơn / Seller accepted order commission policy"
        );
        await SyncCommissions(order!, ct);
        Remember(seller, key, payload, id);
        await db.SaveChangesAsync(ct);
        await CompleteAfterCommission(order!, seller, ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await CommissionAsync(seller, id, ct);
    }

    public async Task<CommissionResponse> CollectCommissionAsync(
        Guid admin,
        Guid id,
        CommissionReceiptRequest r,
        CancellationToken ct
    )
    {
        await RequireMarketplaceAdmin(admin, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var payload = new { feeReceipt = id, request = r };
        var replay = await Replay(admin, r.RequestKey, payload, ct);
        if (replay != null)
            return await CommissionAsync(admin, id, ct);
        var order = await Full.SingleOrDefaultAsync(x => x.Id == id && x.Kind == "Order", ct);
        Need(order != null, "SALES_NOT_FOUND", 404);
        Need(order!.CompletedAt != null, "COMMISSION_ORDER_NOT_COMPLETED");
        var account = await db.Set<MarketplaceCommissionAccount>().SingleOrDefaultAsync(x => x.OrderId == id, ct);
        Need(account != null, "COMMISSION_POLICY_REQUIRED");
        await SyncCommissions(order!, ct);
        var paid = await db.Set<MarketplaceCommissionReceipt>().Where(x => x.OrderId == id).SumAsync(x => x.Amount, ct);
        Need(
            r.Amount > 0
                && Math.Round(r.Amount, order!.Currency == "VND" ? 0 : 2) == r.Amount
                && r.Amount + paid <= account!.Charge,
            "COMMISSION_RECEIPT_EXCEEDS_DUE"
        );
        Need(
            r.Reference.Trim().Length is > 0 and <= 200 && r.Issuer.Trim().Length is > 0 and <= 200,
            "EXTERNAL_REFERENCE_REQUIRED",
            400
        );
        var reference = r.Reference.Trim().ToUpperInvariant();
        var issuer = r.Issuer.Trim().ToUpperInvariant();
        await CheckCommissionBankReference(reference, ct);
        Need(
            !await db.Set<MarketplaceCommissionReceipt>()
                .AnyAsync(x => x.Reference == reference && x.Issuer == issuer, ct),
            "EXTERNAL_REFERENCE_ALREADY_RECORDED"
        );
        db.Add(
            new MarketplaceCommissionReceipt
            {
                OrderId = id,
                ActorId = admin,
                Amount = r.Amount,
                Reference = reference,
                Issuer = issuer,
                CreatedAt = Now,
            }
        );
        Notice(order!.OrganizationId, id, "Đã thu phí sàn / Commission received · " + order.Number);
        Remember(admin, r.RequestKey, payload, id);
        await db.SaveChangesAsync(ct);
        await CompleteAfterCommission(order!, admin, ct);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await CommissionAsync(admin, id, ct);
    }
}
