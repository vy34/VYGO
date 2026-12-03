using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private static PaymentScheduleTerms? ScheduleTerms(SalesDocument d) =>
        PaymentScheduleCalculator.Read<PaymentScheduleTerms>(d.PaymentScheduleJson);

    private static bool SellerRecordedPayment(SalesDocument d) =>
        d.Kind == "Payment" && d.Events.Any(e => e.Action == "Create" && e.ActorId != d.BuyerId);

    private static void ValidateSchedule(PaymentScheduleTerms terms, decimal total, string currency)
    {
        Need(
            terms.Lines is { Length: > 0 and <= 12 }
                && !string.IsNullOrWhiteSpace(terms.TimeZoneId)
                && terms.TimeZoneId.Length <= 100,
            "PAYMENT_SCHEDULE_INVALID",
            400
        );
        try
        {
            _ = PaymentScheduleCalculator.Zone(terms);
        }
        catch (Exception e) when (e is TimeZoneNotFoundException or InvalidTimeZoneException)
        {
            throw new TradeException("PAYMENT_TIMEZONE_INVALID", 400);
        }
        Need(
            terms.Lines.All(l =>
                l != null
                && l.Id != Guid.Empty
                && !string.IsNullOrWhiteSpace(l.Label)
                && l.Label.Length <= 120
                && l.AmountType is "Percentage" or "Fixed" or "Balance"
                && l.Trigger is "OrderConfirmed" or "FullReceipt" or "EachReceipt" or "FixedDate"
                && l.Days is >= 0 and <= 3650
                && (l.Trigger == "FixedDate" ? l.DueOn != null && l.Days == 0 : l.DueOn == null)
                && (!l.RequiredBeforeDelivery || l.Trigger is "OrderConfirmed" or "FixedDate")
                && (l.AmountType == "Balance" ? l.Value == 0 : l.Value > 0)
                && (l.AmountType != "Percentage" || l.Value <= 100 && Math.Round(l.Value, 6) == l.Value)
                && (
                    l.AmountType != "Fixed"
                    || l.Value <= total && PaymentScheduleCalculator.Round(l.Value, currency) == l.Value
                )
            ),
            "PAYMENT_SCHEDULE_INVALID",
            400
        );
        Need(
            terms.Lines.Select(l => l.Id).Distinct().Count() == terms.Lines.Length
                && terms.Lines.Count(l => l.AmountType == "Balance") == 1
                && terms.Lines[^1].AmountType == "Balance",
            "PAYMENT_SCHEDULE_INVALID",
            400
        );
        Need(
            PaymentScheduleCalculator.Amounts(terms, total, currency).All(a => a >= 0),
            "PAYMENT_SCHEDULE_EXCEEDS_TOTAL",
            400
        );
    }

    private async Task<PaymentScheduleResponse> ScheduleResponse(
        SalesDocument order,
        Guid actor,
        SalesDocument[] docs,
        OrderMoneyResponse money,
        CancellationToken ct
    )
    {
        var response = PaymentScheduleCalculator.Calculate(order, docs, Progress(order, docs), money, Now);
        var authority = actor == order.BuyerId || await Role(actor, order.OrganizationId, ct) is "Owner" or "Approver";
        var canChange = authority && order.State is "Accepted" or "Closed" && order.CompletedAt == null;
        return response with
        {
            CanPropose = canChange && response.Proposal == null && PendingShipmentCancellation(order) == null,
            CanReview =
                canChange && response.Proposal != null && response.Proposal.ProposedByBuyer != (actor == order.BuyerId),
            CanWithdraw =
                canChange && response.Proposal != null && response.Proposal.ProposedByBuyer == (actor == order.BuyerId),
            DeliveryPaymentOverridden = DeliveryPaymentOverridden(order),
            CanOverrideDelivery =
                actor != order.BuyerId
                && authority
                && order.State == "Accepted"
                && order.CompletedAt == null
                && response.BeforeDeliveryOutstanding > 0
                && !DeliveryPaymentOverridden(order),
        };
    }

    public async Task<SalesDocumentResponse> PaymentScheduleAsync(
        Guid actor,
        Guid id,
        PaymentScheduleCommand r,
        CancellationToken ct
    )
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var payload = new { id, schedule = r };
        var replay = await Replay(actor, r.RequestKey, payload, ct);
        if (replay != null)
            return await GetAsync(actor, replay.Value, ct);
        var order = await Owned(actor, id, ct);
        Need(
            order.Kind == "Order" && order.State is "Accepted" or "Closed" && order.CompletedAt == null,
            "PAYMENT_SCHEDULE_LOCKED"
        );
        Need(r.ExpectedVersion == Convert.ToBase64String(order.RowVersion), "REQUEST_CHANGED");
        var role = await Role(actor, order.OrganizationId, ct);
        var buyer = actor == order.BuyerId;
        Need(buyer || role is "Owner" or "Approver", "SALES_ACTION_FORBIDDEN", 403);
        Need(r.Reason.Trim().Length is >= 3 and <= 1500, "REASON_REQUIRED", 400);
        var proposal = PaymentScheduleCalculator.Read<PaymentScheduleProposal>(order.PaymentScheduleProposalJson);
        switch (r.Action)
        {
            case "Propose":
                Need(PendingShipmentCancellation(order) == null, "SHIPMENT_CANCELLATION_PENDING");
                Need(proposal == null, "PAYMENT_SCHEDULE_PROPOSAL_EXISTS");
                Need(r.Terms != null, "PAYMENT_SCHEDULE_INVALID", 400);
                ValidateSchedule(r.Terms!, order.Total, order.Currency);
                order.PaymentScheduleProposalJson = JsonSerializer.Serialize(
                    new PaymentScheduleProposal(r.Terms!, buyer, r.Reason.Trim(), Now)
                );
                break;
            case "Accept":
            case "Reject":
                Need(proposal != null && proposal.ProposedByBuyer != buyer, "CASE_COUNTERPARTY_REQUIRED", 403);
                if (r.Action == "Accept")
                {
                    ValidateSchedule(proposal!.Terms, order.Total, order.Currency);
                    // Preserve the complete accepted version in shared history, including all previous deadlines.
                    var previous = ScheduleTerms(order);
                    Event(
                        order,
                        actor,
                        "PaymentSchedulePrevious",
                        JsonSerializer.Serialize(new { Revision = order.PaymentScheduleRevision, previous?.TimeZoneId })
                    );
                    foreach (var line in previous?.Lines ?? [])
                        Event(order, actor, "PaymentSchedulePreviousLine", JsonSerializer.Serialize(line));
                    order.PaymentScheduleJson = JsonSerializer.Serialize(proposal.Terms);
                    order.PaymentScheduleRevision++;
                    order.PaymentTerms =
                        "Theo lịch thanh toán đã chấp thuận / Per accepted payment schedule · "
                        + order.PaymentScheduleRevision;
                    Event(order, actor, "CompletionReopened", "Payment schedule changed");
                }
                order.PaymentScheduleProposalJson = "";
                break;
            case "Withdraw":
                Need(proposal != null && proposal.ProposedByBuyer == buyer, "SALES_ACTION_FORBIDDEN", 403);
                order.PaymentScheduleProposalJson = "";
                break;
            case "Remind":
                Need(!buyer && ScheduleTerms(order) != null, "SALES_ACTION_FORBIDDEN", 403);
                Need(
                    !order.Events.Any(e => e.Action == "PaymentScheduleRemind" && e.CreatedAt > Now.AddHours(-24)),
                    "PAYMENT_REMINDER_TOO_SOON"
                );
                var docs = await OrderDocuments(order, ct);
                var money = await OrderMoney(order, ct, documents: docs);
                var schedule = PaymentScheduleCalculator.Calculate(order, docs, Progress(order, docs), money, Now);
                Need(schedule.Due > 0, "PAYMENT_NOT_DUE");
                var pending = schedule.Installments.Where(i => i.DueOn <= schedule.Today).Sum(i => i.Pending);
                var unreported = Math.Max(0, schedule.Due - pending);
                if (unreported > 0)
                    Notice(
                        order.BuyerId,
                        id,
                        $"Nhắc khoản đến hạn / Payment due · {order.Number} · {unreported:N2} {order.Currency}"
                    );
                if (pending > 0)
                    Notice(
                        order.OrganizationId,
                        id,
                        $"Cần đối soát tiền / Review payment · {order.Number} · {pending:N2} {order.Currency}"
                    );
                break;
            case "OverrideDelivery":
                Need(!buyer && role is "Owner" or "Approver", "SALES_ACTION_FORBIDDEN", 403);
                Need(
                    order.State == "Accepted" && ScheduleTerms(order) != null && !order.Holds.Any(h => h.Active),
                    "DOCUMENT_LOCKED"
                );
                Event(
                    order,
                    actor,
                    "DeliveryPaymentOverride",
                    Fingerprint(new { order.PaymentScheduleJson, order.PaymentScheduleRevision })
                        + " · "
                        + r.Reason.Trim()
                );
                break;
            default:
                throw new TradeException("SALES_ACTION_FORBIDDEN", 403);
        }
        if (r.Action == "Propose")
            foreach (var line in r.Terms!.Lines)
                Event(order, actor, "PaymentScheduleProposedLine", JsonSerializer.Serialize(line));
        Event(order, actor, "PaymentSchedule" + r.Action, r.Reason.Trim(), r.Action == "Remind");
        Remember(actor, r.RequestKey, payload, order.Id);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await GetAsync(actor, id, ct);
    }

    private async Task CheckDeliveryPayment(SalesDocument order, CancellationToken ct)
    {
        if (ScheduleTerms(order) == null)
            return;
        var docs = await OrderDocuments(order, ct);
        var money = await OrderMoney(order, ct, documents: docs);
        var schedule = PaymentScheduleCalculator.Calculate(order, docs, Progress(order, docs), money, Now);
        var policy = await PaymentPolicy(order, docs, money, schedule, ct);
        Need(!policy.ShipmentBlocked && !policy.AutoCancelEligible, "ORDER_PAYMENT_OVERDUE");
        Need(
            schedule.BeforeDeliveryOutstanding == 0 || DeliveryPaymentOverridden(order),
            "PAYMENT_REQUIRED_BEFORE_DELIVERY"
        );
    }

    private static bool DeliveryPaymentOverridden(SalesDocument order) =>
        order.Events.Any(e =>
            e.Action == "DeliveryPaymentOverride"
            && e.Message.StartsWith(
                Fingerprint(new { order.PaymentScheduleJson, order.PaymentScheduleRevision }) + " · "
            )
        );

    private async Task ValidatePaymentApplications(SalesDocument cash, CancellationToken ct)
    {
        var applications =
            PaymentScheduleCalculator.Read<PaymentApplicationInput[]>(cash.PaymentApplicationsJson) ?? [];
        Need(
            applications.Length <= 100
                && applications.All(a =>
                    a != null
                    && !string.IsNullOrWhiteSpace(a.InstallmentKey)
                    && a.InstallmentKey.Length <= 100
                    && a.Amount > 0
                    && PaymentScheduleCalculator.Round(a.Amount, cash.Currency) == a.Amount
                )
                && applications.Select(a => a.InstallmentKey).Distinct().Count() == applications.Length
                && applications.Sum(a => a.Amount) <= cash.PaidAmount,
            "PAYMENT_APPLICATION_INVALID",
            400
        );
        var order = await OrderFor(cash, ct);
        var today = PaymentScheduleCalculator.Date(Now, order == null ? null : ScheduleTerms(order));
        Need(cash.PaymentDate == null || cash.PaymentDate <= today, "PAYMENT_DATE_INVALID", 400);
        if (applications.Length == 0)
            return;
        Need(
            order != null && cash.Kind is "Payment" or "Advance" && cash.SourceId == order.Id,
            "PAYMENT_APPLICATION_INVALID",
            400
        );
        var docs = await OrderDocuments(order!, ct);
        var money = await OrderMoney(order!, ct, documents: docs);
        var keys = PaymentScheduleCalculator
            .Calculate(order!, docs, Progress(order!, docs), money, Now)
            .Installments.Select(i => i.Key)
            .ToHashSet();
        Need(applications.All(a => keys.Contains(a.InstallmentKey)), "PAYMENT_APPLICATION_INVALID", 400);
    }
}
