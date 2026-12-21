using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Banking.Services;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService(
    VygoDbContext db, SePayWebhookSettings? webhooks = null, BankAccountService? bankAccounts = null
) : ISalesService
{
    private static DateTimeOffset Now => DateTimeOffset.UtcNow;
    private static readonly string[] Kinds =
    [
        "Quotation",
        "Contract",
        "Order",
        "Delivery",
        "Issue",
        "Receipt",
        "Inspection",
        "Invoice",
        "Payment",
        "Advance",
        "Return",
        "Credit",
        "Refund",
    ];

    private static bool Cash(SalesDocument d) => d.Kind is "Payment" or "Advance" or "Refund";

    private static bool BuyerDraft(SalesDocument d) =>
        d.Kind is "Receipt" or "Inspection" or "Payment" or "Advance" or "Return";

    private static bool SettlementKind(string kind) =>
        kind is "Invoice" or "Payment" or "Refund" or "Receipt" or "Inspection" or "Return" or "Credit";

    private static readonly string[] States =
    [
        "Draft",
        "PendingApproval",
        "Approved",
        "Published",
        "Accepted",
        "Declined",
        "Superseded",
        "Confirmed",
        "Closed",
        "Cancelled",
        "AwaitingSeller",
        "ChangesRequested",
    ];

    private static bool ChangesRequested(SalesDocument d) =>
        d.Kind is "Contract" or "Order"
        && (
            d.State == "ChangesRequested"
            || d.State == "Approved"
                && d.Events.Where(e => e.Action is "ChangeRequested" or "Submit" or "Accept" or "Decline")
                    .OrderByDescending(e => e.CreatedAt)
                    .FirstOrDefault()
                    ?.Action == "ChangeRequested"
        );

    private static bool CanEditDraft(SalesDocument d, bool buyer, bool internalUser) =>
        d.State == "Draft"
        && (
            internalUser
                && d.Kind is not ("Receipt" or "Inspection" or "Payment")
                && (!d.BuyerPlacedOrder || d.SellerEditingProposal)
            || buyer && (BuyerDraft(d) && !SellerRecordedPayment(d) || d.BuyerPlacedOrder && !d.SellerEditingProposal)
        );

    private static void Need(bool value, string code, int status = 409)
    {
        if (!value)
            throw new TradeException(code, status);
    }

    private IQueryable<SalesDocument> Full =>
        db.Set<SalesDocument>()
            .Include(x => x.Lines)
            .Include(x => x.Events)
            .Include(x => x.Approvals)
            .Include(x => x.Holds)
            .AsSplitQuery();

    // Serialize short sales commands, including idempotency and cross-document allocations.
    // This conservative first version favors correctness; partition by organization after load testing.
    private async Task Lock(CancellationToken ct) =>
        await db.Database.ExecuteSqlRawAsync(
            "DECLARE @r int; EXEC @r = sp_getapplock @Resource=N'VYGO:SalesWorkflow', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @r < 0 THROW 51001, 'Sales busy', 1;",
            ct
        );

    private async Task<string?> Role(Guid actor, Guid org, CancellationToken ct) =>
        actor == org
            ? "Owner"
            : await db.Set<SalesTeamMember>()
                .Where(x => x.OrganizationId == org && x.UserId == actor && x.Active && x.Accepted)
                .Select(x => x.Role)
                .SingleOrDefaultAsync(ct);

    private static bool Visible(SalesDocument d, Guid actor, string? role) =>
        role is not null && (!d.BuyerPlacedOrder || d.Events.Any(e => e.Action == "PlaceOrder"))
        || d.BuyerId == actor
            && (
                d.Kind == "Quotation"
                    ? d.State is "Published" or "Accepted" or "Declined"
                        || d.PublicationJson.Length > 0 && d.State is "Superseded" or "Closed"
                    : d.State is not ("Draft" or "PendingApproval" or "Cancelled")
                        || BuyerDraft(d)
                        || d.Kind == "Refund"
                        || d.BuyerPlacedOrder
                        || d.Events.Any(e => e.Action == "PaymentOverdueCancelled")
            );

    private async Task<SalesDocument> Owned(Guid actor, Guid id, CancellationToken ct)
    {
        var d = await Full.SingleOrDefaultAsync(x => x.Id == id, ct);
        Need(d is not null && Visible(d, actor, await Role(actor, d.OrganizationId, ct)), "SALES_NOT_FOUND", 404);
        return d!;
    }

    private static string Fingerprint(object payload) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload))));

    private async Task<Guid?> Replay(Guid actor, Guid key, object payload, CancellationToken ct)
    {
        Need(key != Guid.Empty, "REQUEST_KEY_REQUIRED", 400);
        var cmd = await db.Set<SalesCommand>().SingleOrDefaultAsync(x => x.ActorId == actor && x.Key == key, ct);
        if (cmd is null)
            return null;
        Need(cmd.Fingerprint == Fingerprint(payload), "REQUEST_KEY_REUSED");
        return cmd.DocumentId;
    }

    private void Remember(Guid actor, Guid key, object payload, Guid id) =>
        db.Add(
            new SalesCommand
            {
                ActorId = actor,
                Key = key,
                DocumentId = id,
                Fingerprint = Fingerprint(payload),
            }
        );

    private void Event(SalesDocument d, Guid actor, string action, string message = "", bool internalOnly = false)
    {
        d.UpdatedAt = Now;
        var item = new SalesEvent
        {
            DocumentId = d.Id,
            ActorId = actor,
            Action = action,
            Message = message,
            Internal = internalOnly,
            CreatedAt = Now,
        };
        d.Events.Add(item);
        db.Add(item);
        if (action == "PaymentOverdueCancelled")
            return; // The policy worker sends explicit notices to both parties.
        if (internalOnly)
        {
            var recipients = d
                .Approvals.Where(x => x.Active && !x.Approved)
                .Select(x => x.UserId)
                .Append(d.OrganizationId)
                .Distinct();
            if (action is "Submit" or "Approve" or "Return" or "Unapprove")
                foreach (var user in recipients.Where(x => x != actor))
                    Notice(user, d.Id, d.Kind + " " + action + " · " + d.Number);
            if (d.Kind is "Order" or "Contract" && d.State == "Approved" && action is "Submit" or "Approve")
                Notice(d.BuyerId, d.Id, "Điều kiện đơn chờ xác nhận / Order terms awaiting acceptance · " + d.Number);
            if (action is "Hold" or "Release" && Visible(d, d.BuyerId, null))
                Notice(d.BuyerId, d.Id, d.Kind + " " + action + " · " + d.Number);
        }
        else if (
            action
                is not (
                    "Save"
                    or "Create"
                    or "ClosedFrom"
                    or "FinalizeConsent"
                    or "CloseConsent"
                    or "Finalize"
                    or "CommissionPolicyAccepted"
                    or "PaymentSchedulePrevious"
                    or "PaymentSchedulePreviousLine"
                    or "PaymentScheduleProposedLine"
                    or "DeliveryPaymentOverride"
                    or "OrderChangeLine"
                    or "OrderChangePreviousLine"
                    or "OrderChangePrevious"
                    or DeliveryDateAgreed
                    or "ReturnTreatment"
                    or "CaseSettlementProposed"
                    or "CaseSettlementAccepted"
                    or "CaseQualityAccepted"
                    or "FullReceiptMilestone"
                )
            && (!d.BuyerPlacedOrder || d.Events.Any(x => x.Action == "PlaceOrder"))
            && (action != "Close" || d.State == "Closed")
            && (
                Visible(d, d.BuyerId, null)
                || action == "Cancel"
                    && (
                        d.PublicationJson.Length > 0
                        || d.Events.Any(x => x.Action is "Publish" or "SendQuote" or "Accept")
                    )
            )
        )
        {
            Notice(actor == d.BuyerId ? d.OrganizationId : d.BuyerId, d.Id, d.Kind + " " + action + " · " + d.Number);
        }
        // Cash and buyer receipt/return documents become actionable by the other party on creation.
        if (
            action == "Create"
            && !internalOnly
            && (
                Cash(d) && (d.Kind != "Payment" || SellerRecordedPayment(d))
                || d.Kind is "Receipt" or "Inspection" or "Return"
            )
        )
            Notice(actor == d.BuyerId ? d.OrganizationId : d.BuyerId, d.Id, d.Kind + " Created · " + d.Number);
    }

    private static bool Expired(SalesDocument d) =>
        d.Kind == "Contract"
            ? d.EffectiveUntil is not null && d.EffectiveUntil < DateOnly.FromDateTime(Now.UtcDateTime)
            : d.ValidUntil is not null && d.ValidUntil <= Now;

    private static bool Commercial(SalesDocument d) => d.Kind is "Quotation" or "Contract" or "Order";

    private static bool EffectiveOrderSource(SalesDocument d) =>
        !Expired(d)
        && (
            d.Kind != "Contract"
            || d.EffectiveFrom is not null && d.EffectiveFrom <= DateOnly.FromDateTime(Now.UtcDateTime)
        );
}
