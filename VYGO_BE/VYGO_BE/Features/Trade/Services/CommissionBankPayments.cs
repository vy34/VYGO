using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Banking.Contracts;
using VYGO.Api.Features.Banking.Models;
using VYGO.Api.Features.Banking.Services;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private async Task<SalesDocument> CommissionBankOrder(Guid seller, Guid id, CancellationToken ct)
    {
        var order = await Full.SingleOrDefaultAsync(
            x => x.Id == id && x.Kind == "Order" && x.OrganizationId == seller,
            ct
        );
        Need(order != null, "SALES_NOT_FOUND", 404);
        return order!;
    }

    // The VYGO receiving account must be authenticated by Bank Hub and match the
    // account published in commission settings. A typed account number is not verification.
    private Task<SellerBankAccount?> CommissionReceivingBank(CancellationToken ct) =>
        (
            from bank in db.Set<SellerBankAccount>()
            join company in db.Set<BankCompany>() on bank.SellerId equals company.SellerId
            join settings in db.Set<CommissionBankAccount>() on bank.AccountNumber equals settings.AccountNumber
            where
                company.IsPlatform
                && bank.IsDefault
                && bank.Status == "Active"
                && bank.VerifiedAt > Now.AddMinutes(-10)
                && settings.Currency == "VND"
                && bank.BankName == settings.BankName
                && bank.AccountHolder == settings.AccountHolder
            select bank
        ).SingleOrDefaultAsync(ct);

    public async Task<BankPaymentContext> CommissionBankPaymentsAsync(
        Guid seller,
        Guid id,
        bool enabled,
        CancellationToken ct
    )
    {
        var order = await CommissionBankOrder(seller, id, ct);
        if (!enabled)
            return new(false, false, []);
        var bank = await CommissionReceivingBank(ct);
        var fee = await CommissionAsync(seller, id, ct);
        var pending = await db.Set<CommissionPayment>().AnyAsync(x => x.OrderId == id && x.State == "Pending", ct);
        var requests = await db.Set<BankPaymentRequest>()
            .Where(x => x.OrderId == id && x.Purpose == "Commission")
            .OrderByDescending(x => x.CreatedAt)
            .ToArrayAsync(ct);
        return new(
            true,
            bank != null && order.Currency == "VND",
            requests
                .Select(r =>
                    BankResponse(
                        r,
                        bank?.Id == r.BankAccountId
                            && bank.BankAccountXid == r.BankAccountXid
                            && bank.AccountNumber == r.AccountNumber
                            && order.CompletedAt != null
                            && order.Currency == "VND"
                            && !pending
                            && r.ExpiresAt > Now,
                        fee.Outstanding
                    )
                )
                .ToArray()
        )
        {
            Outstanding = fee.Outstanding,
        };
    }

    public async Task<BankPaymentResponse> CreateCommissionBankPaymentAsync(Guid seller, Guid id, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        await BankAccountService.Lock(db, ct);
        var order = await CommissionBankOrder(seller, id, ct);
        Need(order.CompletedAt != null, "COMMISSION_ORDER_NOT_COMPLETED");
        Need(order.Currency == "VND", "BANK_PAYMENT_UNAVAILABLE");
        Need(
            !await db.Set<CommissionPayment>().AnyAsync(x => x.OrderId == id && x.State == "Pending", ct),
            "COMMISSION_PAYMENT_PENDING"
        );
        var fee = await CommissionAsync(seller, id, ct);
        Need(fee.Outstanding > 0 && fee.Outstanding <= 1000000000000000m, "COMMISSION_RECEIPT_EXCEEDS_DUE");
        var bank = await CommissionReceivingBank(ct);
        Need(
            bank != null
                && System.Text.RegularExpressions.Regex.IsMatch(bank.BankBin, @"^\d{6}$")
                && System.Text.RegularExpressions.Regex.IsMatch(bank.AccountNumber, @"^[a-zA-Z0-9]{1,19}$"),
            "BANK_ACCOUNT_UNAVAILABLE"
        );
        var active = await db.Set<BankPaymentRequest>()
            .Where(x =>
                x.Purpose == "Commission"
                && x.OrderId == id
                && (x.Status == "Pending" || x.Status == "PartiallyPaid")
                && x.ExpiresAt > Now
            )
            .ToArrayAsync(ct);
        var current = active.SingleOrDefault(x =>
            x.BankAccountId == bank!.Id
            && x.BankAccountXid == bank.BankAccountXid
            && x.AccountNumber == bank.AccountNumber
        );
        foreach (var old in active.Where(x => x != current))
            old.Status = "Superseded";
        if (current == null)
        {
            string code;
            do
            {
                code = "VYGO" + Guid.NewGuid().ToString("N")[..24].ToUpperInvariant();
            } while (await db.Set<BankPaymentRequest>().AnyAsync(x => x.PaymentCode == code, ct));
            current = new()
            {
                Purpose = "Commission",
                OrderId = id,
                SellerId = seller,
                BuyerId = order.BuyerId,
                BankAccountId = bank!.Id,
                InstallmentKey = "commission",
                PaymentCode = code,
                TransferMemo = $"VYGO HH {order.Number} {code}",
                BankAccountXid = bank.BankAccountXid,
                BankName = bank.BankName,
                BankBin = bank.BankBin,
                AccountNumber = bank.AccountNumber,
                AccountHolder = bank.AccountHolder,
                ExpectedAmount = fee.Outstanding,
                CreatedAt = Now,
                ExpiresAt = Now.AddHours(24),
            };
            db.Add(current);
            Event(order, seller, "CommissionBankPaymentRequested", code, internalOnly: true);
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return BankResponse(current, true, fee.Outstanding);
    }

    private async Task ReconcileCommissionCredit(
        BankTransaction t,
        BankCredit credit,
        BankPaymentRequest r,
        CancellationToken ct
    )
    {
        void Review(string reason)
        {
            t.Status = "ReviewRequired";
            t.ReviewReason = reason;
        }
        var bank = await db.Set<SellerBankAccount>().SingleOrDefaultAsync(x => x.Id == r.BankAccountId, ct);
        if (
            bank == null
            || !await db.Set<BankCompany>().AnyAsync(x => x.SellerId == bank.SellerId && x.IsPlatform, ct)
            || bank.BankAccountXid != credit.AccountXid
            || r.BankAccountXid != credit.AccountXid
            || r.AccountNumber != credit.AccountNumber
        )
        {
            Review("BANK_ACCOUNT_MISMATCH");
            return;
        }
        if (
            credit.OccurredAt < r.CreatedAt.AddMinutes(-2)
            || credit.OccurredAt > r.ExpiresAt
            || credit.OccurredAt > Now.AddMinutes(5)
        )
        {
            Review("PAYMENT_TIME_OUTSIDE_REQUEST");
            return;
        }
        var order = await Full.SingleAsync(x => x.Id == r.OrderId, ct);
        if (
            order.OrganizationId != r.SellerId
            || order.CompletedAt == null
            || order.Currency != "VND"
            || r.Status is not ("Pending" or "PartiallyPaid" or "Paid")
        )
        {
            Review("ORDER_REQUIRES_REVIEW");
            return;
        }
        if (await db.Set<CommissionPayment>().AnyAsync(x => x.OrderId == order.Id && x.State == "Pending", ct))
        {
            Review("MANUAL_PAYMENT_PENDING");
            return;
        }
        var reference = credit.Id.ToUpperInvariant();
        if (await db.Set<MarketplaceCommissionReceipt>().AnyAsync(x => x.Reference == reference, ct))
        {
            Review("TRANSACTION_ALREADY_RECORDED_MANUALLY");
            return;
        }
        var fee = await CommissionAsync(r.SellerId, order.Id, ct);
        var amount = Math.Max(0, Math.Min(credit.Amount, Math.Min(r.ExpectedAmount - r.PaidAmount, fee.Outstanding)));
        if (amount == 0)
        {
            Review("NO_REMAINING_BALANCE");
            return;
        }
        var receipt = new MarketplaceCommissionReceipt
        {
            OrderId = order.Id,
            ActorId = Guid.Empty,
            Amount = amount,
            Reference = reference,
            Issuer = "SEPAY BANK HUB",
            CreatedAt = Now,
        };
        var payment = new CommissionPayment
        {
            OrderId = order.Id,
            SellerId = r.SellerId,
            RequestKey = Guid.NewGuid(),
            Amount = amount,
            Currency = "VND",
            Reference = reference,
            BankName = r.BankName,
            AccountNumber = r.AccountNumber,
            AccountHolder = r.AccountHolder,
            TransferMemo = r.TransferMemo,
            State = "Confirmed",
            ReceiptId = receipt.Id,
            ReviewNote = "Đã đối soát tự động qua ngân hàng / Automatically reconciled by bank",
            CreatedAt = Now,
            ReviewedAt = Now,
        };
        db.Add(receipt);
        db.Add(payment);
        db.Add(
            new CommissionBankAllocation
            {
                PaymentRequestId = r.Id,
                BankTransactionId = t.Id,
                CommissionPaymentId = payment.Id,
                CommissionReceiptId = receipt.Id,
                Amount = amount,
                CreatedAt = Now,
            }
        );
        r.PaidAmount += amount;
        r.Status = r.PaidAmount == r.ExpectedAmount ? "Paid" : "PartiallyPaid";
        t.AllocatedAmount = amount;
        t.Status = credit.Amount > amount ? "ReviewRequired" : "Matched";
        t.ReviewReason = credit.Amount > amount ? "EXCESS_AMOUNT" : null;
        Event(
            order,
            Guid.Empty,
            "CommissionBankPaymentReceived",
            $"{r.PaymentCode} · {credit.Id} · {amount:0} VND",
            internalOnly: true
        );
        var admins = await (
            from grant in db.UserRoles
            join role in db.Roles on grant.RoleId equals role.Id
            where role.Name == "Admin"
            select grant.UserId
        )
            .Distinct()
            .ToArrayAsync(ct);
        foreach (var recipient in admins.Append(r.SellerId).Distinct())
            Notice(
                recipient,
                order.Id,
                $"Đã thu hoa hồng tự động / Commission received · {order.Number} · {amount:0} VND"
            );
        db.Add(
            new BankOutboxMessage
            {
                Purpose = "Commission",
                OrderId = order.Id,
                SellerId = r.SellerId,
                PaymentRequestId = r.Id,
                CreatedAt = Now,
            }
        );
        await db.SaveChangesAsync(ct);
        await CompleteAfterCommission(order, Guid.Empty, ct);
    }
}
