using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Banking.Contracts;
using VYGO.Api.Features.Banking.Models;
using VYGO.Api.Features.Banking.Services;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private async Task<SalesDocument> BankOrder(Guid actor, Guid id, CancellationToken ct)
    {
        var order = await Owned(actor, id, ct);
        Need(order.Kind == "Order", "SALES_NOT_FOUND", 404);
        return order;
    }

    private static BankPaymentResponse BankResponse(BankPaymentRequest r, bool usable, decimal outstanding)
    {
        var remaining = Math.Max(0, Math.Min(r.ExpectedAmount - r.PaidAmount, outstanding));
        var status = r.Status;
        var memo = r.TransferMemo.Length > 0 ? r.TransferMemo : r.PaymentCode;
        if (status is "Pending" or "PartiallyPaid" && !usable)
            status = "Unavailable";
        var qr =
            usable && remaining > 0 && status is "Pending" or "PartiallyPaid"
                ? $"https://img.vietqr.io/image/{Uri.EscapeDataString(r.BankBin)}-{Uri.EscapeDataString(r.AccountNumber)}-print.svg?amount={remaining:0}&addInfo={Uri.EscapeDataString(memo)}&accountName={Uri.EscapeDataString(r.AccountHolder)}"
                : null;
        return new(
            r.Id,
            r.OrderId,
            r.InstallmentKey,
            r.PaymentCode,
            r.ExpectedAmount,
            r.PaidAmount,
            remaining,
            status,
            r.BankName,
            r.AccountNumber,
            r.AccountHolder,
            qr,
            r.ExpiresAt,
            r.TransferMemo
        );
    }

    public async Task<BankPaymentContext> BankPaymentsAsync(Guid actor, Guid id, bool enabled, CancellationToken ct)
    {
        var order = await BankOrder(actor, id, ct);
        var liveAccount = webhooks?.AccountXid(order.OrganizationId);
        if (!enabled && liveAccount == null)
            return new(false, false, []);
        var docs = await OrderDocuments(order, ct);
        var money = await OrderMoney(order, ct, documents: docs);
        var schedule = PaymentScheduleCalculator.Calculate(order, docs, Progress(order, docs), money, Now);
        if (liveAccount != null && order.CompletedAt == null && schedule.Active && money.Outstanding > 0)
            await bankAccounts!.SyncOrderAccountAsync(order.OrganizationId, ct);
        var verifiedAfter = Now.AddMinutes(-10);
        var accounts = await db.Set<SellerBankAccount>()
            .Where(x =>
                x.SellerId == order.OrganizationId
                && x.Status == "Active"
                && x.VerifiedAt > verifiedAfter
                && (liveAccount != null ? x.BankAccountXid == liveAccount
                    : !x.BankAccountXid.StartsWith(SePayWebhookSettings.AccountPrefix))
                && !db.Set<BankCompany>().Any(c => c.SellerId == x.SellerId && c.IsPlatform)
            )
            .ToArrayAsync(ct);
        var requests = await db.Set<BankPaymentRequest>()
            .Where(x => x.OrderId == id && x.Purpose == "Order")
            .OrderByDescending(x => x.CreatedAt)
            .ToArrayAsync(ct);
        return new(
            true,
            accounts.Length > 0,
            requests
                .Select(r =>
                {
                    var installment = schedule.Installments.SingleOrDefault(x => x.Key == r.InstallmentKey);
                    var usable =
                        r.ScheduleRevision == order.PaymentScheduleRevision
                        && r.ExpiresAt > Now
                        && order.CompletedAt == null
                        && order.State is "Accepted" or "Closed"
                        && schedule.Active
                        && installment?.DueOn != null
                        && !order.Holds.Any(x => x.Active)
                        && PendingOrderChange(order) == null
                        && accounts.Any(a =>
                            a.Id == r.BankAccountId && a.AccountNumber == r.AccountNumber && a.BankBin == r.BankBin
                        );
                    return BankResponse(
                        r,
                        usable,
                        Math.Min(
                            money.Outstanding - money.DeclaredPending,
                            (installment?.Outstanding ?? 0) - (installment?.Pending ?? 0)
                        )
                    );
                })
                .ToArray()
        );
    }

    public async Task<BankPaymentResponse> CreateBankPaymentAsync(
        Guid actor,
        Guid id,
        string installmentKey,
        CancellationToken ct
    )
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        await BankAccountService.Lock(db, ct);
        var order = await BankOrder(actor, id, ct);
        Need(
            actor == order.BuyerId || await Role(actor, order.OrganizationId, ct) is "Owner" or "Approver",
            "SALES_ACTION_FORBIDDEN",
            403
        );
        Need(
            order.State is "Accepted" or "Closed"
                && order.CompletedAt == null
                && order.Currency == "VND"
                && !order.Holds.Any(x => x.Active)
                && (order.PaymentScheduleProposalJson.Length == 0 || ScheduleTerms(order) != null)
                && PendingOrderChange(order) == null,
            "BANK_PAYMENT_UNAVAILABLE"
        );
        var docs = await OrderDocuments(order, ct);
        var money = await OrderMoney(order, ct, documents: docs);
        Need(
            !docs.Any(x => x.SourceId == order.Id && x.Kind is "Payment" or "Advance" && x.State == "Draft"),
            "BANK_PAYMENT_UNAVAILABLE"
        );
        var schedule = PaymentScheduleCalculator.Calculate(order, docs, Progress(order, docs), money, Now);
        var installment = schedule.Installments.SingleOrDefault(x => x.Key == installmentKey);
        // DueOn is the deadline, not the earliest payment date. Null still blocks untriggered milestones.
        Need(schedule.Active && installment?.DueOn != null, "PAYMENT_NOT_DUE");
        var amount = Math.Min(
            installment!.Outstanding - installment.Pending,
            money.Outstanding - money.DeclaredPending
        );
        Need(amount > 0 && amount <= 1000000000000000m, "BANK_PAYMENT_UNAVAILABLE");
        var liveAccount = webhooks?.AccountXid(order.OrganizationId);
        var bank = await db.Set<SellerBankAccount>()
            .SingleOrDefaultAsync(
                x =>
                    x.SellerId == order.OrganizationId
                    && x.IsDefault
                    && x.Status == "Active"
                    && (liveAccount != null ? x.BankAccountXid == liveAccount
                        : !x.BankAccountXid.StartsWith(SePayWebhookSettings.AccountPrefix))
                    && !db.Set<BankCompany>().Any(c => c.SellerId == x.SellerId && c.IsPlatform),
                ct
            );
        Need(
            bank != null
                && bank.VerifiedAt > Now.AddMinutes(-10)
                && System.Text.RegularExpressions.Regex.IsMatch(bank.BankBin, @"^\d{6}$")
                && System.Text.RegularExpressions.Regex.IsMatch(bank.AccountNumber, @"^[a-zA-Z0-9]{1,19}$"),
            "BANK_ACCOUNT_UNAVAILABLE"
        );
        var current = await db.Set<BankPaymentRequest>()
            .Where(x =>
                x.Purpose == "Order"
                && x.OrderId == id
                && x.InstallmentKey == installmentKey
                && x.ScheduleRevision == order.PaymentScheduleRevision
                && (x.Status == "Pending" || x.Status == "PartiallyPaid")
                && x.ExpiresAt > Now
            )
            .SingleOrDefaultAsync(ct);
        if (current != null && (current.BankAccountId != bank!.Id
            || current.AccountNumber != bank.AccountNumber || current.BankBin != bank.BankBin))
        {
            current.Status = "Superseded";
            current = null;
        }
        if (current == null)
        {
            var orderCode = order.Number.Replace("-", "").ToUpperInvariant();
            var lineNumber = Array.FindIndex(schedule.Terms!.Lines, line => line.Id == installment.LineId) + 1;
            string code;
            // Include the order and installment in new memos. Keep issued requests intact,
            // and check uniqueness under the sales lock before saving the new identifier.
            do
            {
                code = System.Text.RegularExpressions.Regex.IsMatch(orderCode, @"^ORD[0-9]{1,12}$")
                    ? $"VYGO {orderCode} D{lineNumber} " + Guid.NewGuid().ToString("N")[..12].ToUpperInvariant()
                    : "VYGO" + Guid.NewGuid().ToString("N")[..24].ToUpperInvariant();
            } while (await db.Set<BankPaymentRequest>().AnyAsync(r => r.PaymentCode == code, ct));
            current = new()
            {
                OrderId = id,
                SellerId = order.OrganizationId,
                BuyerId = order.BuyerId,
                BankAccountId = bank!.Id,
                ScheduleRevision = order.PaymentScheduleRevision,
                InstallmentKey = installmentKey,
                PaymentCode = code,
                BankAccountXid = bank.BankAccountXid,
                AccountNumber = bank.AccountNumber,
                AccountHolder = bank.AccountHolder,
                BankBin = bank.BankBin,
                BankName = bank.BankName,
                ExpectedAmount = amount,
                CreatedAt = Now,
                ExpiresAt = Now.AddHours(24),
            };
            db.Add(current);
            Event(order, actor, "BankPaymentRequested", current.PaymentCode);
        }
        if (current.TransferMemo.Length == 0)
        {
            var line = schedule.Terms!.Lines.Single(line => line.Id == installment.LineId);
            var lineNumber = Array.FindIndex(schedule.Terms.Lines, term => term.Id == line.Id) + 1;
            var description =
                line.RequiredBeforeDelivery && line.AmountType == "Percentage"
                    ? $"tien coc {line.Value.ToString("0.######", System.Globalization.CultureInfo.InvariantCulture)}%"
                : line.RequiredBeforeDelivery ? "tien tra truoc"
                : line.Trigger == "EachReceipt" ? $"dot {lineNumber} {installment.Label}"
                : line.AmountType == "Balance" ? "phan con lai"
                : $"dot {lineNumber}";
            current.TransferMemo = liveAccount != null ? current.PaymentCode
                : BankHubPayload.PlainText($"Thanh toan {description} don hang {order.Number}");
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return BankResponse(current, true, amount);
    }

    // The inbox, allocation, ordinary sales receipt, fee synchronization and outbox commit together.
    // Use the SAME lock as all manual sales commands, so concurrent manual receipts cannot over-allocate.
    public async Task<bool> ProcessBankInboxAsync(CancellationToken ct, Guid? inboxId = null, BankCredit? verifiedWebhook = null)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var eventType = verifiedWebhook == null ? "Ipn" : SePayWebhookSettings.InboxEvent;
        var inbox = await db.Set<BankWebhookInbox>()
            .Where(x =>
                x.EventType == eventType
                && x.Status == "Received"
                && x.NextAttemptAt <= Now
                && (inboxId == null || x.Id == inboxId)
            )
            .OrderBy(x => x.ReceivedAt)
            .FirstOrDefaultAsync(ct);
        if (inbox == null)
            return false;
        using var json = JsonDocument.Parse(inbox.Payload);
        var credit = verifiedWebhook ?? BankHubPayload.Parse(json.RootElement);
        var provider = verifiedWebhook == null ? "SePayBankHub" : SePayWebhookSettings.Provider;
        var duplicate = await db.Set<BankTransaction>()
            .AnyAsync(x => x.Provider == provider && x.TransactionId == credit.Id, ct);
        if (!duplicate)
        {
            var bankTx = new BankTransaction
            {
                Provider = provider,
                TransactionId = credit.Id,
                BankAccountXid = credit.AccountXid,
                AccountNumber = credit.AccountNumber,
                Direction = credit.Direction,
                Amount = credit.Amount,
                Content = credit.Content,
                TransactionDate = credit.OccurredAt,
                CreatedAt = Now,
                InboxId = inbox.Id,
            };
            db.Add(bankTx);
            await ReconcileBankCredit(bankTx, credit, ct);
        }
        inbox.Status = "Processed";
        inbox.ProcessedAt = Now;
        inbox.ErrorCode = null;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return true;
    }

    private async Task ReconcileBankCredit(BankTransaction t, BankCredit credit, CancellationToken ct)
    {
        void Review(string reason)
        {
            t.Status = "ReviewRequired";
            t.ReviewReason = reason;
        }
        if (credit.Direction != "credit" || credit.Amount == 0)
        {
            t.Status = "Ignored";
            return;
        }
        BankPaymentRequest? r;
        if (credit.PaymentCode != null)
            r = await db.Set<BankPaymentRequest>().SingleOrDefaultAsync(x => x.PaymentCode == credit.PaymentCode, ct);
        else
        {
            // Human memos are matched only against requests for the exact receiving account
            // and transfer time. Never guess when reused memos identify multiple requests.
            var startedBefore = credit.OccurredAt.AddMinutes(2);
            var candidates = await db.Set<BankPaymentRequest>()
                .Where(x =>
                    x.BankAccountXid == credit.AccountXid
                    && x.AccountNumber == credit.AccountNumber
                    && x.CreatedAt <= startedBefore
                    && x.ExpiresAt >= credit.OccurredAt
                    && x.TransferMemo != ""
                )
                .ToArrayAsync(ct);
            var matches = candidates.Where(x => BankHubPayload.ContainsMemo(credit.Content, x.TransferMemo)).ToArray();
            if (matches.Length > 1)
            {
                Review("PAYMENT_MEMO_AMBIGUOUS");
                return;
            }
            r = matches.SingleOrDefault();
        }
        if (r == null)
        {
            Review("PAYMENT_CODE_UNMATCHED");
            return;
        }
        t.PaymentRequestId = r.Id;
        if (r.Purpose == "Commission")
        {
            if (t.Provider == SePayWebhookSettings.Provider)
            {
                Review("BANK_ACCOUNT_MISMATCH");
                return;
            }
            await ReconcileCommissionCredit(t, credit, r, ct);
            return;
        }
        var account = await db.Set<SellerBankAccount>().SingleOrDefaultAsync(x => x.Id == r.BankAccountId, ct);
        if (
            account == null
            || account.SellerId != r.SellerId
            || account.BankAccountXid != credit.AccountXid
            || r.BankAccountXid != credit.AccountXid
            || r.AccountNumber != credit.AccountNumber
        )
        {
            Review("BANK_ACCOUNT_MISMATCH");
            return;
        }
        // Old requests retain their account snapshot even if the seller later unlinks the account.
        // A real transfer made during the request's validity can still be reconciled after delayed delivery.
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
            || order.BuyerId != r.BuyerId
            || order.Currency != "VND"
            || order.CompletedAt != null
            || order.State is not ("Accepted" or "Closed")
            || order.PaymentScheduleRevision != r.ScheduleRevision
            || r.Status is not ("Pending" or "PartiallyPaid" or "Paid")
            || order.Holds.Any(x => x.Active)
            || PendingOrderChange(order) != null
        )
        {
            Review("ORDER_REQUIRES_REVIEW");
            return;
        }
        if (
            await db.Set<SalesDocument>()
                .AnyAsync(
                    x =>
                        x.OrganizationId == r.SellerId
                        && (x.Kind == "Payment" || x.Kind == "Advance")
                        && x.ExternalReference == credit.Id
                        && (x.State == "Confirmed" || x.State == "Closed"),
                    ct
                )
        )
        {
            Review("TRANSACTION_ALREADY_RECORDED_MANUALLY");
            return;
        }
        var docs = await OrderDocuments(order, ct);
        var money = await OrderMoney(order, ct, documents: docs);
        var schedule = PaymentScheduleCalculator.Calculate(order, docs, Progress(order, docs), money, Now);
        var installment = schedule.Installments.SingleOrDefault(x => x.Key == r.InstallmentKey);
        if (!schedule.Active || installment?.DueOn == null)
        {
            Review("INSTALLMENT_NOT_AVAILABLE");
            return;
        }
        // A manual declaration may describe this same transfer; never create a second receipt by guessing.
        if (
            money.DeclaredPending > 0
            || docs.Any(x => x.SourceId == order.Id && x.Kind is "Payment" or "Advance" && x.State == "Draft")
        )
        {
            Review("MANUAL_PAYMENT_PENDING");
            return;
        }
        var amount = Math.Max(
            0,
            Math.Min(
                credit.Amount,
                Math.Min(r.ExpectedAmount - r.PaidAmount, Math.Min(installment.Outstanding, money.Outstanding))
            )
        );
        if (amount == 0)
        {
            Review("NO_REMAINING_BALANCE");
            return;
        }
        var payment = new SalesDocument
        {
            OrganizationId = order.OrganizationId,
            BuyerId = order.BuyerId,
            SellerProfileId = order.SellerProfileId,
            RfqId = order.RfqId,
            RfqRevision = order.RfqRevision,
            RootId = order.RootId,
            SourceId = order.Id,
            Kind = "Payment",
            State = "Confirmed",
            Number = await NextSalesNumber(order.OrganizationId, "Payment", ct),
            Currency = "VND",
            Market = order.Market,
            BuyerName = order.BuyerName,
            SellerName = order.SellerName,
            PaidAmount = amount,
            Total = 0,
            PaymentDate = PaymentScheduleCalculator.Date(credit.OccurredAt, ScheduleTerms(order)),
            ExternalReference = credit.Id,
            Issuer = t.Provider == SePayWebhookSettings.Provider ? "SePay Webhooks" : "SePay Bank Hub",
            CreatedAt = Now,
            UpdatedAt = Now,
            PaymentApplicationsJson = JsonSerializer.Serialize(
                new[] { new PaymentApplicationInput(r.InstallmentKey, amount) }
            ),
        };
        db.Add(payment);
        // Guid.Empty is the system actor; it cannot be supplied through any user command.
        Event(payment, Guid.Empty, "BankConfirmed", $"{r.PaymentCode} · {credit.Id}");
        Event(order, Guid.Empty, "BankPaymentReceived", $"{payment.Number} · {r.PaymentCode} · {amount:0} VND");
        Notice(
            order.OrganizationId,
            order.Id,
            $"Đã nhận tiền tự động / Payment received · {order.Number} · {amount:0} VND"
        );
        r.PaidAmount += amount;
        r.Status = r.PaidAmount == r.ExpectedAmount ? "Paid" : "PartiallyPaid";
        t.AllocatedAmount = amount;
        t.Status = credit.Amount > amount ? "ReviewRequired" : "Matched";
        t.ReviewReason = credit.Amount > amount ? "EXCESS_AMOUNT" : null;
        db.Add(
            new BankPaymentAllocation
            {
                PaymentRequestId = r.Id,
                BankTransactionId = t.Id,
                SalesPaymentId = payment.Id,
                Amount = amount,
                CreatedAt = Now,
            }
        );
        db.Add(
            new BankOutboxMessage
            {
                OrderId = order.Id,
                BuyerId = order.BuyerId,
                SellerId = order.OrganizationId,
                PaymentRequestId = r.Id,
                CreatedAt = Now,
            }
        );
        await db.SaveChangesAsync(ct);
        await SyncCommissions(payment, ct);
    }
}
