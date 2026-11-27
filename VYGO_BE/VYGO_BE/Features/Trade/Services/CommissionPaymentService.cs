using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private async Task CheckCommissionBankReference(string reference, CancellationToken ct)
    {
        Need(
            !await db.Set<VYGO.Api.Features.Banking.Models.BankTransaction>()
                .AnyAsync(
                    x =>
                        x.TransactionId.ToUpper() == reference
                        && x.AllocatedAmount > 0
                        && db.Set<VYGO.Api.Features.Banking.Models.CommissionBankAllocation>()
                            .Any(a => a.BankTransactionId == x.Id),
                    ct
                ),
            "BANK_TRANSACTION_ALREADY_ALLOCATED"
        );
    }

    private static void CommissionCurrency(string currency) =>
        Need(currency is "VND" or "USD" or "EUR", "CURRENCY_INVALID", 400);

    private static CommissionBankResponse CommissionBankResponse(CommissionBankAccount account) =>
        new(
            account.Currency,
            account.BankName,
            account.AccountNumber,
            account.AccountHolder,
            Convert.ToBase64String(account.RowVersion)
        );

    public async Task<CommissionBankResponse?> CommissionBankAsync(Guid actor, string currency, CancellationToken ct)
    {
        CommissionCurrency(currency);
        Need(
            await db.SellerProfiles.AnyAsync(x => x.OwnerUserId == actor, ct) || await IsCommissionAdmin(actor, ct),
            "SALES_FORBIDDEN",
            403
        );
        var account = await db.Set<CommissionBankAccount>().SingleOrDefaultAsync(x => x.Currency == currency, ct);
        return account == null ? null : CommissionBankResponse(account);
    }

    private Task<bool> IsCommissionAdmin(Guid actor, CancellationToken ct) =>
        (
            from grant in db.UserRoles
            join role in db.Roles on grant.RoleId equals role.Id
            where grant.UserId == actor && role.Name == "Admin"
            select grant.UserId
        ).AnyAsync(ct);

    public async Task<CommissionBankResponse> SaveCommissionBankAsync(
        Guid admin,
        string currency,
        CommissionBankRequest r,
        CancellationToken ct
    )
    {
        await RequireMarketplaceAdmin(admin, ct);
        CommissionCurrency(currency);
        Need(
            r.BankName.Trim().Length is > 0 and <= 200
                && r.AccountNumber.Trim().Length is > 0 and <= 50
                && r.AccountHolder.Trim().Length is > 0 and <= 200,
            "COMMISSION_BANK_INVALID",
            400
        );
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var account = await db.Set<CommissionBankAccount>().SingleOrDefaultAsync(x => x.Currency == currency, ct);
        Need(
            (account == null ? "" : Convert.ToBase64String(account.RowVersion)) == r.ExpectedVersion,
            "REQUEST_CHANGED"
        );
        if (account == null)
        {
            account = new() { Currency = currency };
            db.Add(account);
        }
        account.BankName = r.BankName.Trim();
        account.AccountNumber = r.AccountNumber.Trim();
        account.AccountHolder = r.AccountHolder.Trim();
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return CommissionBankResponse(account);
    }

    private async Task<CommissionPaymentResponse> CommissionPaymentResponse(CommissionPayment p, CancellationToken ct)
    {
        var order = await db.Set<SalesDocument>()
            .Where(x => x.Id == p.OrderId)
            .Select(x => new { x.Number, x.SellerName })
            .SingleAsync(ct);
        var files = await db.Set<CommissionPaymentFile>()
            .Where(x => x.PaymentId == p.Id)
            .Select(f => new CommissionProofResponse(f.Id, f.Name, f.ContentType, f.Content.Length))
            .ToArrayAsync(ct);
        return new(
            p.Id,
            p.OrderId,
            order.Number,
            p.SellerId,
            order.SellerName,
            p.Amount,
            p.Currency,
            p.Reference,
            p.BankName,
            p.AccountNumber,
            p.AccountHolder,
            p.TransferMemo,
            p.State,
            p.ReviewNote,
            p.CreatedAt,
            p.ReviewedAt,
            files
        )
        {
            PaymentSource = await db.Set<VYGO.Api.Features.Banking.Models.CommissionBankAllocation>()
                .AnyAsync(x => x.CommissionPaymentId == p.Id, ct)
                ? "SePayBankHub"
                : "Manual",
        };
    }

    public async Task<IReadOnlyList<CommissionPaymentResponse>> CommissionPaymentsAsync(
        Guid actor,
        Guid? order,
        Guid? seller,
        bool admin,
        CancellationToken ct
    )
    {
        if (admin)
            await RequireMarketplaceAdmin(actor, ct);
        else
            Need(await db.SellerProfiles.AnyAsync(x => x.OwnerUserId == actor, ct), "SALES_FORBIDDEN", 403);
        var query = db.Set<CommissionPayment>().AsQueryable();
        if (!admin)
            query = query.Where(x => x.SellerId == actor);
        if (seller != null && admin)
            query = query.Where(x => x.SellerId == seller);
        if (order != null)
            query = query.Where(x => x.OrderId == order);
        // Pending submissions always precede settled history in the review queue.
        var payments = await query
            .OrderBy(x => x.State != "Pending")
            .ThenByDescending(x => x.CreatedAt)
            .Take(100)
            .ToArrayAsync(ct);
        var result = new List<CommissionPaymentResponse>();
        foreach (var payment in payments)
            result.Add(await CommissionPaymentResponse(payment, ct));
        return result;
    }

    public async Task<CommissionPaymentQueueResponse> PendingCommissionPaymentsAsync(Guid admin, CancellationToken ct)
    {
        await RequireMarketplaceAdmin(admin, ct);
        var query = db.Set<CommissionPayment>().Where(x => x.State == "Pending");
        var count = await query.CountAsync(ct);
        var payments = await query.OrderBy(x => x.CreatedAt).ThenBy(x => x.Id).Take(5).ToArrayAsync(ct);
        var rows = new List<CommissionPaymentResponse>();
        foreach (var payment in payments)
            rows.Add(await CommissionPaymentResponse(payment, ct));
        return new(count, rows);
    }

    public async Task<CommissionPaymentResponse> SubmitCommissionPaymentAsync(
        Guid seller,
        Guid id,
        CommissionPaymentInput r,
        CancellationToken ct
    )
    {
        Need(r.RequestKey != Guid.Empty, "REQUEST_KEY_REQUIRED", 400);
        Need(r.Files.Count is >= 1 and <= 10, "PAYMENT_EVIDENCE_REQUIRED", 400);
        foreach (var file in r.Files)
        {
            Need(
                file.Name.Length is > 0 and <= 200 && file.Content.Length is > 4 and <= 5_000_000,
                "FILE_INVALID",
                400
            );
            var bytes = file.Content;
            Need(
                file.ContentType == "application/pdf" && bytes.AsSpan(0, 4).SequenceEqual("%PDF"u8)
                    || file.ContentType == "image/png"
                        && bytes.Length > 8
                        && bytes.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })
                    || file.ContentType == "image/jpeg" && bytes[0] == 255 && bytes[1] == 216 && bytes[2] == 255,
                "FILE_INVALID",
                400
            );
        }
        var fingerprint = Fingerprint(
            new
            {
                id,
                r.Amount,
                r.Reference,
                r.BankVersion,
                Files = r.Files.Select(f => new
                {
                    f.Name,
                    f.ContentType,
                    Hash = Convert.ToHexString(SHA256.HashData(f.Content)),
                }),
            }
        );
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var previous = await db.Set<CommissionPayment>()
            .SingleOrDefaultAsync(x => x.SellerId == seller && x.RequestKey == r.RequestKey, ct);
        if (previous != null)
        {
            Need(previous.Fingerprint == fingerprint, "REQUEST_KEY_REUSED");
            return await CommissionPaymentResponse(previous, ct);
        }
        var order = await Full.SingleOrDefaultAsync(
            x => x.Id == id && x.Kind == "Order" && x.OrganizationId == seller,
            ct
        );
        Need(order != null, "SALES_NOT_FOUND", 404);
        Need(order!.CompletedAt != null, "COMMISSION_ORDER_NOT_COMPLETED");
        var bank = await db.Set<CommissionBankAccount>().SingleOrDefaultAsync(x => x.Currency == order!.Currency, ct);
        Need(bank != null, "COMMISSION_BANK_NOT_CONFIGURED", 400);
        Need(Convert.ToBase64String(bank!.RowVersion) == r.BankVersion, "COMMISSION_BANK_CHANGED");
        await SyncCommissions(order!, ct);
        await db.SaveChangesAsync(ct);
        var fee = await CommissionAsync(seller, id, ct);
        Need(
            !await db.Set<CommissionPayment>().AnyAsync(x => x.OrderId == id && x.State == "Pending", ct),
            "COMMISSION_PAYMENT_PENDING"
        );
        Need(
            r.Amount > 0
                && decimal.Round(r.Amount, order!.Currency == "VND" ? 0 : 2) == r.Amount
                && r.Amount <= fee.Outstanding,
            "COMMISSION_RECEIPT_EXCEEDS_DUE"
        );
        Need(r.Reference.Trim().Length <= 200, "EXTERNAL_REFERENCE_REQUIRED", 400);
        var payment = new CommissionPayment
        {
            OrderId = id,
            SellerId = seller,
            RequestKey = r.RequestKey,
            Fingerprint = fingerprint,
            Amount = r.Amount,
            Currency = order!.Currency,
            Reference = r.Reference.Trim(),
            BankName = bank.BankName,
            AccountNumber = bank.AccountNumber,
            AccountHolder = bank.AccountHolder,
            TransferMemo = "VYGO HH " + order.Number,
            CreatedAt = Now,
        };
        payment.Files = r
            .Files.Select(f => new CommissionPaymentFile
            {
                PaymentId = payment.Id,
                Name = Path.GetFileName(f.Name),
                ContentType = f.ContentType,
                Content = f.Content,
            })
            .ToList();
        db.Add(payment);
        var admins = await (
            from grant in db.UserRoles
            join role in db.Roles on grant.RoleId equals role.Id
            where role.Name == "Admin"
            select grant.UserId
        )
            .Distinct()
            .ToArrayAsync(ct);
        foreach (var admin in admins)
            Notice(
                admin,
                order.Id,
                "Yêu cầu xác nhận thanh toán hoa hồng / Commission payment awaiting confirmation · " + order.Number
            );
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await CommissionPaymentResponse(payment, ct);
    }

    public async Task<CommissionPaymentResponse> ReviewCommissionPaymentAsync(
        Guid admin,
        Guid id,
        CommissionPaymentReview r,
        CancellationToken ct
    )
    {
        await RequireMarketplaceAdmin(admin, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var payload = new { commissionPaymentReview = id, request = r };
        var replay = await Replay(admin, r.RequestKey, payload, ct);
        var payment = await db.Set<CommissionPayment>().SingleOrDefaultAsync(x => x.Id == id, ct);
        Need(payment != null, "FILE_NOT_FOUND", 404);
        if (replay != null)
            return await CommissionPaymentResponse(payment!, ct);
        Need(payment!.State == "Pending", "COMMISSION_PAYMENT_REVIEWED");
        Need(r.Action is "Confirm" or "Reject" && r.Note.Trim().Length <= 1000, "FILTER_INVALID", 400);
        if (r.Action == "Confirm")
        {
            var order = await Full.SingleAsync(x => x.Id == payment.OrderId, ct);
            Need(order.CompletedAt != null, "COMMISSION_ORDER_NOT_COMPLETED");
            await SyncCommissions(order, ct);
            await db.SaveChangesAsync(ct);
            var fee = await CommissionAsync(admin, order.Id, ct);
            Need(payment.Amount <= fee.Outstanding, "COMMISSION_RECEIPT_EXCEEDS_DUE");
            var reference = r.Reference.Trim().ToUpperInvariant();
            var issuer = payment.BankName.Trim().ToUpperInvariant();
            Need(reference.Length is > 0 and <= 200, "EXTERNAL_REFERENCE_REQUIRED", 400);
            await CheckCommissionBankReference(reference, ct);
            Need(
                !await db.Set<MarketplaceCommissionReceipt>()
                    .AnyAsync(x => x.Reference == reference && x.Issuer == issuer, ct),
                "EXTERNAL_REFERENCE_ALREADY_RECORDED"
            );
            var receipt = new MarketplaceCommissionReceipt
            {
                OrderId = payment.OrderId,
                ActorId = admin,
                Amount = payment.Amount,
                Reference = reference,
                Issuer = issuer,
                CreatedAt = Now,
            };
            db.Add(receipt);
            payment.ReceiptId = receipt.Id;
            payment.State = "Confirmed";
        }
        else
        {
            Need(r.Note.Trim().Length >= 3, "REASON_REQUIRED", 400);
            payment.State = "Rejected";
        }
        payment.ReviewNote = r.Note.Trim();
        payment.ReviewedBy = admin;
        payment.ReviewedAt = Now;
        Notice(
            payment.SellerId,
            payment.OrderId,
            r.Action == "Confirm"
                ? "VYGO đã xác nhận thu hoa hồng / Commission payment confirmed"
                : "Minh chứng hoa hồng cần bổ sung / Commission payment rejected"
        );
        Remember(admin, r.RequestKey, payload, payment.OrderId);
        await db.SaveChangesAsync(ct);
        if (r.Action == "Confirm")
        {
            await CompleteAfterCommission(await Full.SingleAsync(x => x.Id == payment.OrderId, ct), admin, ct);
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return await CommissionPaymentResponse(payment, ct);
    }

    public async Task<(string Name, string Type, byte[] Content)> CommissionProofAsync(
        Guid actor,
        Guid payment,
        Guid file,
        CancellationToken ct
    )
    {
        var owner = await db.Set<CommissionPayment>()
            .Where(x => x.Id == payment)
            .Select(x => (Guid?)x.SellerId)
            .SingleOrDefaultAsync(ct);
        Need(owner != null, "FILE_NOT_FOUND", 404);
        if (owner != actor)
            await RequireMarketplaceAdmin(actor, ct);
        var proof = await db.Set<CommissionPaymentFile>()
            .SingleOrDefaultAsync(x => x.PaymentId == payment && x.Id == file, ct);
        Need(proof != null, "FILE_NOT_FOUND", 404);
        return (proof!.Name, proof.ContentType, proof.Content);
    }
}
