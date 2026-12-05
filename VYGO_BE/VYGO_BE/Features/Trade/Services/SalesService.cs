using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService(VygoDbContext db) : ISalesService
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

    private async Task<List<string>> Actions(SalesDocument d, Guid actor, CancellationToken ct)
    {
        if (d.State == "Cancelled")
            return d.Events.Any(e => e.Action == "PaymentOverdueCancelled") ? ["Message"] : [];
        var role = await Role(actor, d.OrganizationId, ct);
        var internalUser = role is not null;
        var buyer = actor == d.BuyerId;
        var authority = role is "Owner" or "Approver";
        var shipmentCancellation = PendingShipmentCancellation(d);
        var actions = new List<string>();
        // Retired issue drafts can be cancelled, but cannot be sent or reserve a shipment.
        if (d.Kind == "Issue" && d.State is "Draft" or "PendingApproval" or "Approved")
            return internalUser ? ["Message", "Cancel"] : [];
        if (d.Kind == "Receipt" && d.State is "Draft" or "PendingApproval" or "Approved")
            return buyer ? ["Message", "Cancel"]
                : internalUser ? ["Message"]
                : [];
        // Recognize requests recorded before the correction workflow changed state as well.
        var changesRequested = ChangesRequested(d);
        if (internalUser && changesRequested)
            actions.AddRange(["Edit", "Submit", "Cancel"]);
        if (d.State != "Cancelled" && (d.Kind != "Quotation" || Visible(d, d.BuyerId, null)))
            actions.Add("Message");
        if (buyer && d.BuyerPlacedOrder && d.SellerEditingProposal && d.State is "Draft" or "PendingApproval")
            actions.Add("Cancel");
        if (
            d.Kind == "Order"
            && (internalUser || buyer)
            && await db.Set<SalesCase>().AnyAsync(x => x.OrderId == d.Id && x.State != "Resolved", ct)
        )
            actions.Add("AttachEvidence");
        if (CanEditDraft(d, buyer, internalUser))
        {
            actions.AddRange(["Edit", "Cancel"]);
            if (buyer && d.BuyerPlacedOrder && !d.SellerEditingProposal)
                actions.Add("PlaceOrder");
            else if (Commercial(d) && internalUser)
                actions.Add("Submit");
            else if (
                d.Kind is "Receipt" or "Inspection" ? buyer : internalUser && d.Kind is not ("Refund" or "Payment")
            )
                actions.Add("Confirm");
        }
        if (buyer && d.Kind == "Payment" && d.State == "Draft" && !SellerRecordedPayment(d))
            actions.Add("SubmitPayment");
        if (authority && SellerRecordedPayment(d) && d.State == "Draft")
            actions.AddRange(["Edit", "Confirm", "Cancel"]);
        if (internalUser && d.Kind == "Payment" && d.State == "Approved")
            actions.Add("Confirm");
        if (internalUser && d.Kind == "Payment" && d.State == "Approved" && !SellerRecordedPayment(d))
            actions.Add("ReturnPayment");
        if (d.State == "Draft" && (internalUser && d.Kind == "Refund" || buyer && d.Kind is "Advance" or "Return"))
            actions.Add("SubmitDocument");
        if (d.State == "Approved" && (buyer && d.Kind == "Refund" || internalUser && d.Kind is "Advance" or "Return"))
            actions.Add("Confirm");
        if (d.Kind == "Quotation" && d.State is "Draft" or "PendingApproval" or "Approved" && internalUser)
            actions.Add("SendQuote");
        if (
            buyer
            && d.Kind == "Quotation"
            && d.State is "Published" or "Accepted"
            && !Expired(d)
            && !d.Holds.Any(x => x.Active)
        )
            actions.Add("Create:Order");
        if (
            buyer
            && d.Kind == "Contract"
            && d.State == "Accepted"
            && EffectiveOrderSource(d)
            && !d.Holds.Any(x => x.Active)
        )
            actions.Add("Create:Order");
        if (d.Kind == "Order" && d.BuyerPlacedOrder && d.State == "AwaitingSeller" && authority)
            actions.AddRange(["ConfirmOrder", "ProposeChange", "Decline"]);
        if (d.Kind == "Order" && d.BuyerPlacedOrder && d.State == "AwaitingSeller" && buyer)
            actions.Add("Cancel");
        if (buyer && d.Kind == "Order" && d.State is "Accepted" or "Closed" && d.CompletedAt == null)
            actions.Add("Create:Payment");
        if (buyer && d.Kind == "Refund" && d.State == "Draft")
            actions.Add("Confirm");
        if (buyer && d.Kind == "Order" && d.State == "Accepted" && !d.Holds.Any(x => x.Active))
            actions.Add("Create:Advance");
        // Existing documents waiting on the retired internal route can be sent directly.
        if (
            internalUser
            && d.State == "PendingApproval"
            && d.Kind is "Order" or "Contract"
            && (!d.BuyerPlacedOrder || d.SellerEditingProposal)
        )
            actions.Add("Submit");
        if (internalUser && d.Kind == "Quotation" && d.State == "Approved" && !Expired(d))
            actions.Add("Publish");
        if (
            buyer
            && !changesRequested
            && !Expired(d)
            && (
                d.Kind == "Quotation" && d.State == "Published"
                || d.Kind is "Contract" or "Order" && d.State == "Approved"
            )
        )
            actions.AddRange(["Accept", "Decline", "RequestChange"]);
        if (internalUser && d.Kind == "Quotation" && d.State is "Approved" or "Published" or "Declined" or "Closed")
            actions.Add("Revise");
        if (authority && d.Kind is "Order" or "Contract" && d.State == "Accepted")
            actions.Add("Hold");
        if (authority && d.Holds.Any(x => x.Active))
            actions.Add("Release");
        if (
            (authority || buyer && d.Kind != "Quotation")
            && d.State is "Accepted" or "Published" or "Confirmed" or "Declined"
        )
            actions.Add("Close");
        if (shipmentCancellation != null)
        {
            if (buyer)
            {
                actions.Remove("Close");
                actions.Add("WithdrawShipmentCancellation");
                if (CanEscalateShipmentCancellation(d, shipmentCancellation))
                    actions.Add("EscalateShipmentCancellation");
            }
            else if (authority)
                actions.Add("RejectShipmentCancellation");
        }
        if (authority && d.State == "Closed" && (d.Kind == "Order" || !Expired(d)) && d.CompletedAt == null)
            actions.Add("Reopen");
        if ((authority || buyer) && d.Kind == "Order" && d.State is "Accepted" or "Closed" && d.CompletedAt == null)
            actions.Add("Finalize");
        if (internalUser && d.State == "Accepted" && (d.Kind == "Order" || !Expired(d)) && !d.Holds.Any(x => x.Active))
        {
            if (d.Kind == "Quotation")
                actions.AddRange(["Create:Contract", "Create:Order"]);
            if (d.Kind == "Contract" && EffectiveOrderSource(d))
                actions.Add("Create:Order");
            if (d.Kind == "Order")
            {
                if (shipmentCancellation == null)
                    actions.Add("Create:Delivery");
                actions.AddRange(["Create:Invoice", "Create:Advance"]);
                if (authority)
                    actions.Add("Create:Payment");
            }
        }
        if (d.Kind is "Delivery" or "Issue" && d.State is "Confirmed" or "Closed")
        {
            if (internalUser && d.Kind == "Delivery")
                actions.Add("Create:Invoice");
            if (buyer && d.Kind == "Delivery" && d.GoodsReceivedOn == null && await HasUnreceivedQuantity(d, ct))
                actions.Add("AcknowledgeDelivery");
        }
        if (internalUser && d.Kind == "Issue" && d.State is "Confirmed" or "Closed")
            actions.Add("Create:Invoice");
        if (buyer && d.Kind == "Invoice" && d.State is "Confirmed" or "Closed")
            actions.Add("Create:Payment");
        if (internalUser && d.Kind == "Invoice" && d.State is "Confirmed" or "Closed")
            actions.Add("Create:Credit");
        if ((buyer || internalUser) && d.Kind == "Receipt" && d.State is "Confirmed" or "Closed")
            actions.Add("Create:Return");
        if (
            (buyer || internalUser)
            && d.Kind == "Delivery"
            && d.State is "Confirmed" or "Closed"
            && d.GoodsReceivedOn != null
            && !await db.Set<SalesDocument>()
                .AnyAsync(
                    x => x.SourceId == d.Id && x.Kind == "Receipt" && (x.State == "Confirmed" || x.State == "Closed"),
                    ct
                )
        )
            actions.Add("Create:Return");
        if (
            buyer
            && d.Kind == "Receipt"
            && d.State is "Confirmed" or "Closed"
            && d.Lines.Any(x => x.AcceptedQuantity + x.RejectedQuantity < x.Quantity)
        )
            actions.Add("Create:Inspection");
        if (internalUser && d.Kind is "Payment" or "Advance" && d.State is "Confirmed" or "Closed")
            actions.AddRange(["Allocate", "Create:Refund"]);
        if (d.Kind == "Quotation" && await db.Rfqs.AnyAsync(x => x.Id == d.RfqId && x.Revision != d.RfqRevision, ct))
        {
            actions.RemoveAll(x => x is "Submit" or "Publish" or "SendQuote" or "Accept" || x.StartsWith("Create:"));
            if (internalUser && d.State == "Draft")
                actions.Add("Revise");
        }
        if (d.Kind == "Quotation" && await RfqDeadlinePassed(d, ct))
            actions.RemoveAll(a => a is "Submit" or "Publish" or "SendQuote");
        if (
            d.Kind == "Quotation"
            && await db.Rfqs.AnyAsync(
                x => x.Id == d.RfqId && x.Status != "Open" && x.Status != "Submitted" && x.Status != "Responded",
                ct
            )
        )
            actions.RemoveAll(a => a is "Submit" or "Publish" or "SendQuote" or "Revise");
        if (d.Kind == "Return" && d.State is "Draft" or "Approved")
        {
            var createdByBuyer = d.Events.FirstOrDefault(e => e.Action == "Create")?.ActorId == d.BuyerId;
            var creatorSide = createdByBuyer ? buyer : internalUser;
            var counterparty = createdByBuyer ? authority : buyer;
            actions.RemoveAll(a => a is "Edit" or "Cancel" or "Confirm" or "SubmitDocument");
            if (d.State == "Draft" && creatorSide)
                actions.AddRange(["Edit", "Cancel", "SubmitDocument"]);
            if (counterparty)
                actions.Add("Confirm");
        }
        if (
            d.Kind == "Delivery"
            && d.State is "Draft" or "PendingApproval" or "Approved"
            && await OrderFor(d, ct) is { } order
            && PendingShipmentCancellation(order) != null
        )
            actions.RemoveAll(a => a is "Edit" or "Confirm" or "Submit" or "Approve");
        return actions;
    }

    private IQueryable<SalesDocument> VisibleDocuments(Guid actor, bool buyerOnly = false)
    {
        var orgs = db.Set<SalesTeamMember>()
            .Where(x => x.UserId == actor && x.Active && x.Accepted)
            .Select(x => x.OrganizationId);
        return db.Set<SalesDocument>()
            .Where(d =>
                !buyerOnly && (d.OrganizationId == actor || orgs.Contains(d.OrganizationId))
                    && (!d.BuyerPlacedOrder || d.Events.Any(e => e.Action == "PlaceOrder"))
                || d.BuyerId == actor
                    && (
                        d.Kind == "Quotation"
                            ? d.State == "Published"
                                || d.State == "Accepted"
                                || d.State == "Declined"
                                || d.PublicationJson != "" && (d.State == "Superseded" || d.State == "Closed")
                            : d.State != "Draft" && d.State != "PendingApproval" && d.State != "Cancelled"
                                || d.Kind == "Receipt"
                                || d.Kind == "Inspection"
                                || d.Kind == "Payment"
                                || d.Kind == "Advance"
                                || d.Kind == "Return"
                                || d.Kind == "Refund"
                                || d.BuyerPlacedOrder
                                || d.Events.Any(e => e.Action == "PaymentOverdueCancelled")
                    )
            );
    }

    public async Task<IReadOnlyList<SalesRevisionResponse>> HistoryAsync(Guid actor, Guid id, CancellationToken ct)
    {
        var d = await Owned(actor, id, ct);
        var internalUser = await Role(actor, d.OrganizationId, ct) is not null;
        return await VisibleDocuments(actor)
            .AsNoTracking()
            .Where(x => x.RootId == d.RootId && x.Kind == d.Kind)
            .OrderByDescending(x => x.Revision)
            .Select(x => new SalesRevisionResponse(
                x.Id,
                x.Number,
                x.Revision,
                x.State,
                x.Currency,
                x.Kind == "Payment" || x.Kind == "Advance" || x.Kind == "Refund" ? x.PaidAmount : x.Total,
                x.Destination,
                x.ValidUntil,
                x.CreatedAt,
                x.UpdatedAt,
                x.Events.Where(e => internalUser || !e.Internal)
                    .OrderBy(e => e.CreatedAt)
                    .ThenBy(e => e.Id)
                    .Select(e => new SalesEventResponse(e.ActorId, e.Action, e.Message, e.CreatedAt) { Id = e.Id })
                    .ToArray()
            ))
            .ToArrayAsync(ct);
    }

    private IQueryable<SalesDocument> SalesListQuery(
        Guid actor,
        string? kind,
        string? state,
        string? search,
        Guid? rfqId,
        DateTimeOffset? validUntilFrom,
        DateTimeOffset? validUntilBefore,
        bool effectiveOnly,
        SalesColumnFilters? columns,
        bool buyerOnly = false
    )
    {
        Need(kind is null || Kinds.Contains(kind), "FILTER_INVALID", 400);
        Need(state is null || States.Contains(state), "FILTER_INVALID", 400);
        Need(
            validUntilFrom is null || validUntilBefore is null || validUntilFrom < validUntilBefore,
            "FILTER_INVALID",
            400
        );
        var visible = VisibleDocuments(actor, buyerOnly);
        // Pick the latest visible revision before filtering/counting so old states cannot reappear as duplicate rows.
        // A seller's private revision must not hide the last quotation shared with the buyer.
        var q = visible.Where(d =>
            !visible.Any(newer => newer.RootId == d.RootId && newer.Kind == d.Kind && newer.Revision > d.Revision)
        );
        if (kind is not null)
            q = q.Where(x => x.Kind == kind);
        if (rfqId is not null)
            q = q.Where(x =>
                x.RfqId == rfqId
                || db.Set<SalesSourceLink>()
                    .Any(l =>
                        l.DocumentId == x.Id && db.Set<SalesDocument>().Any(s => s.Id == l.SourceId && s.RfqId == rfqId)
                    )
            );
        if (state is not null)
            q = q.Where(x => x.State == state);
        if (validUntilFrom is not null)
            q = q.Where(x => x.ValidUntil >= validUntilFrom);
        if (validUntilBefore is not null)
            q = q.Where(x => x.ValidUntil < validUntilBefore);
        if (effectiveOnly)
        {
            var now = Now;
            var today = DateOnly.FromDateTime(now.UtcDateTime);
            q = q.Where(x =>
                x.Kind == "Quotation" && (x.ValidUntil == null || x.ValidUntil > now)
                || x.Kind == "Contract"
                    && x.EffectiveFrom != null
                    && x.EffectiveFrom <= today
                    && (x.EffectiveUntil == null || x.EffectiveUntil >= today)
            );
        }
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim();
            Need(s.Length <= 200, "FILTER_INVALID", 400);
            q = q.Where(x => x.Number.Contains(s) || x.BuyerName.Contains(s) || x.SellerName.Contains(s));
        }
        if (columns is not null)
        {
            Need(
                new[] { columns.Number, columns.Partner, columns.Destination }.All(value =>
                    value is null || value.Length <= 200
                ),
                "FILTER_INVALID",
                400
            );
            if (!string.IsNullOrWhiteSpace(columns.Number))
            {
                var term = columns.Number.Trim();
                q = q.Where(x => x.Number.Contains(term));
            }
            if (!string.IsNullOrWhiteSpace(columns.Partner))
            {
                var term = columns.Partner.Trim();
                q = q.Where(x => (x.BuyerId == actor ? x.SellerName : x.BuyerName).Contains(term));
            }
            if (!string.IsNullOrWhiteSpace(columns.Destination))
            {
                var term = columns.Destination.Trim();
                q = q.Where(x => x.Destination.Contains(term));
            }
        }
        return q;
    }

    private const int SalesPageSize = 12;

    private static IOrderedQueryable<SalesDocument> SalesListOrder(IQueryable<SalesDocument> query) =>
        query.OrderByDescending(x => x.UpdatedAt).ThenBy(x => x.Id);

    public async Task<SalesPage> ListAsync(
        Guid actor,
        string? kind,
        string? state,
        string? search,
        int page,
        CancellationToken ct,
        Guid? rfqId = null,
        DateTimeOffset? validUntilFrom = null,
        DateTimeOffset? validUntilBefore = null,
        bool effectiveOnly = false,
        SalesColumnFilters? columns = null,
        string? work = null
    )
    {
        Need(
            work is null || new[] { "Mine", "Waiting", "DueSoon", "Overdue", "Issues", "Commission" }.Contains(work),
            "FILTER_INVALID",
            400
        );
        var q = SalesListQuery(
            actor,
            kind,
            state,
            search,
            rfqId,
            validUntilFrom,
            validUntilBefore,
            effectiveOnly,
            columns
        );
        if (work != null)
        {
            var settled = FilterCompletedOrders(db.Set<SalesDocument>(), "Completed").Select(d => d.Id);
            q = q.Where(d =>
                d.Kind == "Order"
                && (d.BuyerId == actor ? d.CompletedAt == null : !settled.Contains(d.Id))
                && d.State != "Cancelled"
                && d.State != "Declined"
                && d.State != "Superseded"
            );
            if (work == "Commission")
                q = q.Where(d => d.BuyerId != actor && d.CompletedAt != null);
            var candidates = await SalesListOrder(q).Select(d => d.Id).ToArrayAsync(ct);
            var matched = new List<SalesDocumentResponse>();
            var matchedCount = 0;
            page = Math.Max(1, page);
            foreach (var candidate in candidates)
            {
                var doc = await GetAsync(actor, candidate, ct);
                var tasks = doc.Guidance?.Tasks ?? [];
                var hasMyWork = tasks.Any(t => t.CanAct);
                var matches = work switch
                {
                    "Mine" => hasMyWork,
                    "Waiting" => !hasMyWork && tasks.Count > 0,
                    "Commission" => doc.BuyerId != actor
                        && doc.CompletedAt != null
                        && doc.WorkflowStatus?.StartsWith("AwaitingCommission") == true,
                    "DueSoon" => doc.PaymentSchedule?.Installments.Any(i =>
                        i.Outstanding > 0
                        && i.DueOn >= doc.PaymentSchedule.Today
                        && i.DueOn <= doc.PaymentSchedule.Today.AddDays(7)
                    ) == true,
                    "Overdue" => doc.PaymentSchedule?.Overdue > 0,
                    "Issues" => doc.Holds.Any(h => h.Active),
                    _ => false,
                };
                if (!matches)
                    continue;
                if (matchedCount >= (page - 1L) * SalesPageSize && matched.Count < SalesPageSize)
                    matched.Add(doc);
                matchedCount++;
            }
            return new(matched, page, (int)Math.Ceiling((double)matchedCount / SalesPageSize), matchedCount);
        }
        var count = await q.CountAsync(ct);
        page = Math.Max(1, page);
        var totalPages = (int)Math.Ceiling((double)count / SalesPageSize);
        if (page > totalPages)
            return new([], page, totalPages, count);
        var ids = await SalesListOrder(q)
            .Skip((page - 1) * SalesPageSize)
            .Take(SalesPageSize)
            .Select(x => x.Id)
            .ToArrayAsync(ct);
        var result = new List<SalesDocumentResponse>();
        foreach (var id in ids)
            result.Add(await GetAsync(actor, id, ct));
        return new(result, page, totalPages, count);
    }

    public Task<SalesDocumentResponse> GetAsync(Guid actor, Guid id, CancellationToken ct) =>
        GetDocumentAsync(actor, id, ct, true);

    private async Task<SalesDocumentResponse> GetDocumentAsync(
        Guid actor,
        Guid id,
        CancellationToken ct,
        bool includeCompletion
    )
    {
        var d = await Owned(actor, id, ct);
        var role = await Role(actor, d.OrganizationId, ct);
        var parties = await PartyNames(d, ct);
        var ids = d.Lines.Select(x => x.Id).ToArray();
        var children = await (
            from l in db.Set<SalesLine>()
            join doc in db.Set<SalesDocument>() on l.DocumentId equals doc.Id
            where
                l.SourceLineId != null
                && ids.Contains(l.SourceLineId.Value)
                && doc.State != "Cancelled"
                && (
                    !doc.BuyerPlacedOrder
                    || doc.State == "AwaitingSeller"
                    || doc.Events.Any(e => e.Action == "PlaceOrder")
                )
            select new
            {
                l.SourceLineId,
                l.Quantity,
                l.AcceptedQuantity,
                doc.Kind,
                doc.State,
            }
        ).ToArrayAsync(ct);
        var receipts = await (
            from l in db.Set<SalesLine>()
            join doc in db.Set<SalesDocument>() on l.DocumentId equals doc.Id
            join parent in db.Set<SalesLine>() on l.SourceLineId equals parent.Id
            where
                doc.Kind == "Receipt"
                && (doc.State == "Confirmed" || doc.State == "Closed")
                && parent.SourceLineId != null
                && ids.Contains(parent.SourceLineId.Value)
            select new
            {
                parent.SourceLineId,
                l.Quantity,
                l.AcceptedQuantity,
            }
        ).ToArrayAsync(ct);
        decimal Sum(Guid line, string kind, bool accepted = false) =>
            children
                .Where(x => x.SourceLineId == line && x.Kind == kind && x.State is "Confirmed" or "Closed")
                .Sum(x => accepted ? x.AcceptedQuantity : x.Quantity);
        var balance = await Balance(d, ct);
        var files = await db.Set<SalesAttachment>()
            .Where(x => x.DocumentId == id && (role != null || x.Shared))
            .Select(x => new SalesFileResponse(x.Id, x.Name, x.Shared) { Size = x.Content.Length })
            .ToArrayAsync(ct);
        var availableActions = await Actions(d, actor, ct);
        // Legacy approval commands remain valid for existing integrations; the quotation UI sends directly.
        if (d.Kind == "Quotation")
            availableActions.RemoveAll(action =>
                action is "Submit" or "Approve" or "Return" or "Unapprove" or "Publish"
            );
        var storefront = await db
            .SellerProfiles.Where(x => x.Id == d.SellerProfileId)
            .Select(x => x.StorefrontJson)
            .SingleOrDefaultAsync(ct);
        var sellerAddress = "";
        if (!string.IsNullOrWhiteSpace(storefront))
        {
            try
            {
                sellerAddress =
                    JsonSerializer
                        .Deserialize<StorefrontContent>(
                            storefront,
                            new JsonSerializerOptions(JsonSerializerDefaults.Web)
                        )
                        ?.Address ?? "";
            }
            catch (JsonException)
            { /* Older storefront data may not contain a usable public address. */
            }
        }
        if (string.IsNullOrWhiteSpace(sellerAddress))
        {
            // The issuer's business address can predate their public storefront.
            var companyProfile = await db
                .OnboardingRecords.AsNoTracking()
                .Where(x => x.OwnerId == d.OrganizationId && x.Role == "Seller" && x.Completed)
                .Select(x => x.DraftJson)
                .SingleOrDefaultAsync(ct);
            if (!string.IsNullOrWhiteSpace(companyProfile))
            {
                try
                {
                    using var companyDocument = JsonDocument.Parse(companyProfile);
                    if (
                        companyDocument.RootElement.ValueKind == JsonValueKind.Object
                        && companyDocument.RootElement.TryGetProperty("company", out var company)
                        && company.ValueKind == JsonValueKind.Object
                        && company.TryGetProperty("address", out var address)
                        && address.ValueKind == JsonValueKind.String
                    )
                        sellerAddress = address.GetString()?.Trim() ?? "";
                }
                catch (JsonException)
                { /* A missing business address stays blank on the document. */
                }
            }
        }
        var orderDocs = d.Kind == "Order" ? await OrderDocuments(d, ct) : null;
        var orderProgress = orderDocs != null ? Progress(d, orderDocs).ToDictionary(p => p.LineId) : null;
        if (orderProgress != null && orderProgress.Values.All(line => line.Shipped + line.Closed >= line.Ordered))
            availableActions.Remove("EscalateShipmentCancellation");
        var confirmedAt = orderDocs != null ? OrderConfirmedAt(d) : null;
        var canPreviewLateShipmentDiscount =
            availableActions.Contains("Create:Order")
            || d.Kind == "Order"
                && confirmedAt == null
                && d.State is "Draft" or "AwaitingSeller" or "PendingApproval" or "Approved" or "ChangesRequested";
        var deliveryDateHistory = OrderDeliveryDateHistory(d);
        var expectedDelivery =
            orderDocs != null
                ? deliveryDateHistory.LastOrDefault()?.ExpectedOn ?? ProcessingDeliveryDate(d, confirmedAt ?? Now)
                : null;
        var orderMoney = orderDocs != null ? await OrderMoney(d, ct, documents: orderDocs) : null;
        var workflowStatus =
            orderDocs != null && includeCompletion ? await OrderWorkflowStatus(d, orderMoney!, orderDocs, ct) : null;
        if (d.Kind == "Order" && d.BuyerId == actor && d.CompletedAt != null && includeCompletion)
            workflowStatus = "TransactionCompleted";
        var schedule = orderDocs != null ? await ScheduleResponse(d, actor, orderDocs, orderMoney!, ct) : null;
        OrderOperationsResponse? operations =
            orderDocs != null ? OrderOperations(d, orderDocs, orderMoney!, schedule!) : null;
        DateOnly? goodsReceiptToday = null;
        if (d.Kind == "Delivery" && await OrderFor(d, ct) is { } shippingOrder)
        {
            var shippingDocs = await OrderDocuments(shippingOrder, ct);
            var shippingMoney = await OrderMoney(shippingOrder, ct, documents: shippingDocs);
            schedule = await ScheduleResponse(shippingOrder, actor, shippingDocs, shippingMoney, ct);
            operations = OrderOperations(shippingOrder, shippingDocs, shippingMoney, schedule);
            goodsReceiptToday = schedule.Today;
        }
        var flow = d.Kind == "Order" && includeCompletion ? await FlowAsync(actor, d.Id, ct) : null;
        var guidance = flow?.Guidance;
        return new(
            d.Id,
            d.OrganizationId,
            d.BuyerId,
            d.RfqId,
            d.RootId,
            d.SourceId,
            d.Kind,
            d.Number,
            d.Revision,
            d.State,
            Convert.ToBase64String(d.RowVersion),
            parties.Buyer,
            parties.Seller,
            d.Market,
            d.Currency,
            d.ValidUntil,
            d.NeededOn,
            d.Destination,
            d.Incoterm,
            d.IncotermPlace,
            d.PaymentTerms,
            d.Packaging,
            d.Notes,
            role is null ? "" : d.InternalNotes,
            d.ExternalReference,
            d.Issuer,
            d.DocumentDiscount,
            d.Fee,
            d.FeeTaxRate,
            d.Total,
            d.PaidAmount,
            balance.Paid,
            d.ApprovalMode,
            actor == d.BuyerId,
            d.CreatedAt,
            d.UpdatedAt,
            d.Lines.OrderBy(x => x.Position)
                .Select(l => new SalesLineResponse(
                    l.Id,
                    l.SourceLineId,
                    l.ProductId,
                    l.Name,
                    l.Unit,
                    l.Specifications,
                    l.Lot,
                    role is null ? "" : l.Warehouse,
                    l.Quantity,
                    l.AcceptedQuantity,
                    l.RejectedQuantity,
                    l.UnitPrice,
                    l.DiscountRate,
                    l.TaxTreatment,
                    l.TaxRate,
                    l.Discount,
                    l.Net,
                    l.Tax,
                    l.Total,
                    Sum(l.Id, "Delivery"),
                    Sum(l.Id, "Issue"),
                    orderProgress != null ? orderProgress[l.Id].Received
                        : d.Kind == "Delivery" && d.GoodsReceivedOn != null ? l.Quantity
                        : Sum(l.Id, "Receipt") + receipts.Where(x => x.SourceLineId == l.Id).Sum(x => x.Quantity),
                    orderProgress != null ? orderProgress[l.Id].Accepted
                        : d.Kind == "Delivery" && d.GoodsReceivedOn != null ? l.Quantity
                        : Sum(l.Id, "Receipt", true)
                            + receipts.Where(x => x.SourceLineId == l.Id).Sum(x => x.AcceptedQuantity),
                    Sum(l.Id, "Invoice"),
                    children
                        .Where(x => x.SourceLineId == l.Id && x.Kind == "Order" && x.State != "Declined")
                        .Sum(x => x.Quantity)
                )
                {
                    OrderedQuantity = children
                        .Where(x => x.SourceLineId == l.Id && x.Kind == "Order" && x.State is "Accepted" or "Closed")
                        .Sum(x => x.Quantity),
                    ClosedQuantity = l.ClosedQuantity,
                    TaxCode = l.TaxCode,
                })
                .ToArray(),
            d.Events.Where(x => role is not null || !x.Internal)
                .OrderBy(x => x.CreatedAt)
                .ThenBy(x => x.Id)
                .Select(x => new SalesEventResponse(x.ActorId, x.Action, x.Message, x.CreatedAt) { Id = x.Id })
                .ToArray(),
            role is null
                ? []
                : d
                    .Approvals.Select(x => new SalesApprovalResponse(
                        x.UserId,
                        x.Position,
                        x.Round,
                        x.Approved,
                        x.Active
                    ))
                    .ToArray(),
            d.Holds.Select(x => new SalesHoldResponse(
                    x.Id,
                    role is null ? "Tạm dừng xử lý / Processing on hold" : x.Reason,
                    x.Active
                ))
                .ToArray(),
            files,
            availableActions
        )
        {
            ReturnTreatment = ReturnTreatment(d),
            OrderChanges = d.Kind == "Order" && includeCompletion ? await OrderChanges(d, actor, ct) : null,
            GoodsReceiptToday = goodsReceiptToday,
            Operations = operations,
            Shipment = d.Kind == "Delivery" ? RecordedShipment(d) : null,
            Guidance = guidance,
            PaymentSource = Cash(d)
                ? d.Events.Any(e => e.Action == "BankConfirmed")
                    ? "SePayBankHub"
                    : "UserRecorded"
                : null,
            CanAddAttachments =
                d.Kind == "Contract" && d.State is "Approved" or "Accepted"
                || actor == d.BuyerId && SellerRecordedPayment(d) && Posted(d),
            EffectiveFrom = d.EffectiveFrom,
            EffectiveUntil = d.EffectiveUntil,
            SellerAddress = sellerAddress,
            DeliveryMethod = d.DeliveryMethod,
            ShipByOn = d.Kind == "Quotation" ? QuotationDeliveryDate(d) : d.ShipByOn,
            DeliveryMode = d.Kind == "Quotation" ? QuotationDeliveryMode(d) : d.DeliveryMode,
            DeliveryLeadDays = d.DeliveryLeadDays,
            QuotedDeliveryOn = d.Kind == "Quotation" ? QuotationDeliveryDate(d) : d.QuotedDeliveryOn,
            RequestedDeliveryOn = d.RequestedDeliveryOn,
            ProposedDeliveryOn = d.Kind == "Order" && d.State == "Approved" ? d.ShipByOn : null,
            OfficialDeliveryOn = confirmedAt != null || d.Kind == "Order" && d.State == "Accepted" ? d.ShipByOn : null,
            ExpectedDeliveryOn = expectedDelivery,
            ActualDeliveryOn = orderDocs != null ? ActualDeliveryDate(orderDocs, orderProgress!.Values) : null,
            RequestedDeliveryBeforeLeadTime = d.RequestedDeliveryOn < expectedDelivery,
            LimitOrderQuantity = d.LimitOrderQuantity,
            DeliveryDateHistory = deliveryDateHistory,
            BuyerPlacedOrder = d.BuyerPlacedOrder,
            SellerEditingProposal = d.SellerEditingProposal,
            Money = orderMoney,
            AvailableLateShipmentDiscountPercent =
                includeCompletion
                && canPreviewLateShipmentDiscount
                && await AvailableLateShipmentDiscountSource(d, ct) != null
                    ? LateShipmentDiscountPercent
                    : null,
            WorkflowStatus = workflowStatus,
            RfqRevision = d.RfqRevision,
            RfqChanged =
                d.Kind == "Quotation"
                && await db.Rfqs.AnyAsync(x => x.Id == d.RfqId && x.Revision != d.RfqRevision, ct),
            RelatedReturnId = d.RelatedReturnId,
            CompletedAt = d.CompletedAt,
            CommissionOutstanding = flow?.CommissionOutstanding ?? 0,
            Credited = balance.Credited,
            Refunded = balance.Refunded,
            Outstanding = balance.Outstanding,
            Unallocated = balance.Unallocated,
            PaymentScheduleTerms = ScheduleTerms(d),
            PaymentDate = d.PaymentDate,
            GoodsReceivedOn = d.GoodsReceivedOn,
            PaymentApplications =
                PaymentScheduleCalculator.Read<PaymentApplicationInput[]>(d.PaymentApplicationsJson) ?? [],
            PaymentSchedule = schedule,
            PaymentPolicy =
                orderDocs != null && includeCompletion
                    ? await PaymentPolicy(d, orderDocs, orderMoney!, schedule!, ct)
                    : null,
            BuyerPaymentRestriction =
                Commercial(d) && includeCompletion
                    ? await BuyerPaymentRestriction(d.BuyerId, d.OrganizationId, ct)
                    : null,
            Allocations = await AllocationResponses(d.Id, ct),
            Sources = await SourceResponses(d.Id, ct),
            ExchangeRate = d.ExchangeRate,
            ExchangeRateDate = d.ExchangeRateDate,
            ExchangeRateSource = d.ExchangeRateSource,
        };
    }

    private async Task<(string Buyer, string Seller)> PartyNames(SalesDocument d, CancellationToken ct)
    {
        var (buyer, seller) = await PartySnapshots(d, ct);
        return (await BuyerBusinessName(d.BuyerId, buyer, ct), seller);
    }

    private async Task<(string Buyer, string Seller)> PartySnapshots(SalesDocument d, CancellationToken ct)
    {
        var buyer = d.BuyerName;
        var seller = d.SellerName;
        if (string.IsNullOrWhiteSpace(buyer) || string.IsNullOrWhiteSpace(seller))
        {
            // Older revisions omitted the party snapshots. Prefer the original quotation over live account names.
            var root = await db.Set<SalesDocument>()
                .AsNoTracking()
                .Where(x => x.Id == d.RootId)
                .Select(x => new { x.BuyerName, x.SellerName })
                .SingleOrDefaultAsync(ct);
            if (string.IsNullOrWhiteSpace(buyer))
                buyer = root?.BuyerName ?? "";
            if (string.IsNullOrWhiteSpace(seller))
                seller = root?.SellerName ?? "";
            if (string.IsNullOrWhiteSpace(buyer) || string.IsNullOrWhiteSpace(seller))
            {
                var rfq = await db
                    .Rfqs.AsNoTracking()
                    .Where(x => x.Id == d.RfqId)
                    .Select(x => new { x.BuyerName, x.SellerName })
                    .SingleAsync(ct);
                if (string.IsNullOrWhiteSpace(buyer))
                    buyer = rfq.BuyerName;
                if (string.IsNullOrWhiteSpace(seller))
                    seller = rfq.SellerName;
            }
        }
        return (buyer, seller);
    }

    private async Task<string> BuyerBusinessName(Guid buyerId, string fallback, CancellationToken ct)
    {
        var json = await db
            .OnboardingRecords.AsNoTracking()
            .Where(x => x.OwnerId == buyerId && x.Role == "Buyer")
            .Select(x => x.DraftJson)
            .SingleOrDefaultAsync(ct);
        return BuyerBusinessNameFromProfile(json, fallback);
    }

    private static string BuyerBusinessNameFromProfile(string? json, string fallback)
    {
        if (string.IsNullOrWhiteSpace(json))
            return fallback;
        try
        {
            using var draft = JsonDocument.Parse(json);
            if (
                draft.RootElement.ValueKind == JsonValueKind.Object
                && draft.RootElement.TryGetProperty("profile", out var profile)
                && profile.ValueKind == JsonValueKind.Object
                && profile.TryGetProperty("companyName", out var company)
                && company.ValueKind == JsonValueKind.String
                && !string.IsNullOrWhiteSpace(company.GetString())
            )
                return company.GetString()!.Trim();
        }
        catch (JsonException)
        { /* Keep the document name when an older profile cannot be read. */
        }
        return fallback;
    }

    private async Task SourceCheck(
        SalesDocument d,
        SalesDocument source,
        CancellationToken ct,
        IReadOnlyList<SalesLine>? selected = null
    )
    {
        var committedQuotationOrder = source.Kind == "Quotation" && d.Kind == "Order" && d.State == "Accepted";
        Need(
            committedQuotationOrder
                || source.State is "Accepted" or "Confirmed"
                || d.BuyerPlacedOrder && source.Kind == "Quotation" && source.State == "Published"
                || source.State == "Closed"
                    && d.Kind
                        is "Payment"
                            or "Refund"
                            or "Credit"
                            or "Return"
                            or "Receipt"
                            or "Inspection"
                            or "Invoice",
            "SOURCE_UNAVAILABLE"
        );
        Need(
            committedQuotationOrder
                || (d.Kind is not ("Order" or "Contract") || !Expired(source))
                    && (!source.Holds.Any(x => x.Active) || Cash(d) || d.Kind is "Return" or "Credit"),
            "SOURCE_UNAVAILABLE"
        );
        if (source.Kind == "Quotation" && d.Kind == "Order")
        {
            if (d.SourceId == source.Id)
                d.DirectQuotationRootId = PrivateBuyerDraft(d) ? null : source.RootId;
        }
        if (Cash(d))
        {
            await CheckCashSource(d, source, ct);
            return;
        }
        var selectedLines = selected ?? d.Lines;
        Need(
            selectedLines.Count > 0
                && selectedLines.All(x => x.SourceLineId is not null)
                && selectedLines.Select(x => x.SourceLineId).Distinct().Count() == selectedLines.Count,
            "SOURCE_LINE_REQUIRED",
            400
        );
        foreach (var line in selectedLines)
        {
            var origin = source.Lines.SingleOrDefault(x => x.Id == line.SourceLineId);
            Need(
                origin is not null
                    && origin.Unit == line.Unit
                    && origin.Name == line.Name
                    && origin.ProductId == line.ProductId,
                "SOURCE_LINE_MISMATCH",
                400
            );
            var used =
                source.Kind == "Quotation" && d.Kind == "Order" && !source.LimitOrderQuantity
                    ? 0
                    : await (
                        from l in db.Set<SalesLine>()
                        join doc in ReservedDocuments on l.DocumentId equals doc.Id
                        where l.SourceLineId == line.SourceLineId && doc.Kind == d.Kind && doc.Id != d.Id
                        select l.Quantity
                    ).SumAsync(ct);
            if (source.Kind == "Order" && d.Kind == "Delivery")
                used -= Progress(source, await OrderDocuments(source, ct))
                    .Single(p => p.LineId == origin!.Id)
                    .ReplacementReturned;
            Need(
                used + line.Quantity
                    <= origin!.Quantity
                        - (d.Kind == "Inspection" ? origin.AcceptedQuantity + origin.RejectedQuantity : 0),
                "SOURCE_QUANTITY_EXCEEDED"
            );
            if (d.Kind == "Inspection")
                Need(
                    line.AcceptedQuantity + line.RejectedQuantity == line.Quantity,
                    "INSPECTION_QUANTITY_REQUIRED",
                    400
                );
            if (d.Kind is "Delivery" or "Issue" or "Receipt" or "Inspection" or "Invoice" or "Return" or "Credit")
            {
                Need(
                    line.Specifications == origin.Specifications
                        && line.UnitPrice == origin.UnitPrice
                        && line.DiscountRate == origin.DiscountRate
                        && line.TaxRate == origin.TaxRate
                        && line.TaxTreatment == origin.TaxTreatment,
                    "SOURCE_PRICE_MISMATCH",
                    400
                );
                Need(
                    line.TaxCode.Length == 0 || origin.TaxCode.Length == 0 || line.TaxCode == origin.TaxCode,
                    "SOURCE_PRICE_MISMATCH",
                    400
                );
                if (origin.TaxCode.Length > 0)
                    line.TaxCode = origin.TaxCode;
            }
        }
        if (d.Kind == "Credit")
            await CheckCredit(d, source, ct);
        if (d.Kind == "Invoice")
        {
            var used = await db.Set<SalesDocument>()
                .Where(x => x.Id != d.Id && x.SourceId == source.Id && x.Kind == "Invoice" && x.State != "Cancelled")
                .SumAsync(x => x.Total, ct);
            Need(used + d.Total <= source.Total, "INVOICE_EXCEEDS_BALANCE");
            // Resolve the order across either the direct or delivery -> issue route.
            var ancestor = source;
            for (var depth = 0; depth < 4 && ancestor.Kind != "Order" && ancestor.SourceId is Guid parent; depth++)
                ancestor = await Full.SingleAsync(x => x.Id == parent, ct);
            if (ancestor.Kind == "Order")
            {
                var sourceIds = new List<Guid> { ancestor.Id };
                for (var depth = 0; depth < 3; depth++)
                {
                    var found = await db.Set<SalesDocument>()
                        .Where(x =>
                            x.SourceId != null
                            && sourceIds.Contains(x.SourceId.Value)
                            && (x.Kind == "Delivery" || x.Kind == "Issue")
                            && x.State != "Cancelled"
                        )
                        .Select(x => x.Id)
                        .ToArrayAsync(ct);
                    sourceIds.AddRange(found.Where(x => !sourceIds.Contains(x)));
                }
                var orderBilled = await db.Set<SalesDocument>()
                    .Where(x =>
                        x.Id != d.Id
                        && x.Kind == "Invoice"
                        && x.SourceId != null
                        && sourceIds.Contains(x.SourceId.Value)
                        && x.State != "Cancelled"
                    )
                    .SumAsync(x => x.Total, ct);
                Need(orderBilled + d.Total <= ancestor.Total, "INVOICE_EXCEEDS_BALANCE");
                var priorInvoices = await Full.Where(x =>
                        x.Id != d.Id
                        && x.Kind == "Invoice"
                        && x.SourceId != null
                        && sourceIds.Contains(x.SourceId.Value)
                        && x.State != "Cancelled"
                    )
                    .ToArrayAsync(ct);
                foreach (var orderLine in ancestor.Lines)
                {
                    decimal priorQuantity = 0,
                        proposed = 0;
                    foreach (var l in priorInvoices.SelectMany(x => x.Lines))
                        if (await OrderLineFor(l, ct) == orderLine.Id)
                            priorQuantity += l.Quantity;
                    foreach (var l in d.Lines)
                        if (await OrderLineFor(l, ct) == orderLine.Id)
                            proposed += l.Quantity;
                    Need(priorQuantity + proposed <= orderLine.Quantity, "INVOICE_QUANTITY_EXCEEDED");
                }
            }
        }
        // Avoid double execution through the direct route and the delivery/issue route.
        if (source.Kind == "Order" && d.Kind == "Issue")
            Need(
                !await db.Set<SalesDocument>()
                    .AnyAsync(x => x.SourceId == source.Id && x.State != "Cancelled" && x.Kind == "Delivery", ct),
                "SOURCE_ROUTE_CONFLICT"
            );
        if (source.Kind == "Order" && d.Kind == "Delivery")
            Need(
                !await db.Set<SalesDocument>()
                    .AnyAsync(
                        x =>
                            x.SourceId == source.Id
                            && x.Kind == "Issue"
                            && (x.State == "Confirmed" || x.State == "Closed"),
                        ct
                    ),
                "SOURCE_ROUTE_CONFLICT"
            );
        if (source.Kind == "Order" && d.Kind is "Delivery" or "Issue")
            Need(
                !await db.Set<SalesDocument>()
                    .AnyAsync(
                        x =>
                            x.Kind == "Receipt"
                            && x.State != "Cancelled"
                            && x.State != "Declined"
                            && db.Set<SalesDocument>()
                                .Any(i => i.Id == x.SourceId && i.Kind == "Invoice" && i.SourceId == source.Id),
                        ct
                    ),
                "SOURCE_ROUTE_CONFLICT"
            );
    }

    private static void Calculate(SalesDocument d)
    {
        decimal Round(decimal value) => Math.Round(value, d.Currency == "VND" ? 0 : 2, MidpointRounding.AwayFromZero);
        var bases = d
            .Lines.Select(x =>
                Round(x.Quantity * x.UnitPrice) - Round(Round(x.Quantity * x.UnitPrice) * x.DiscountRate / 100)
            )
            .ToArray();
        var sum = bases.Sum();
        Need(d.DocumentDiscount <= sum, "DISCOUNT_EXCEEDS_AMOUNT", 400);
        decimal remaining = d.DocumentDiscount;
        var last = Array.FindLastIndex(bases, x => x > 0);
        for (var i = 0; i < d.Lines.Count; i++)
        {
            var l = d.Lines[i];
            var allocated =
                i == last ? remaining
                : sum == 0 ? 0
                : Math.Min(remaining, Round(d.DocumentDiscount * bases[i] / sum));
            remaining -= allocated;
            l.Net = bases[i] - allocated;
            l.Discount = Round(l.Quantity * l.UnitPrice) - l.Net;
            l.Tax = l.TaxTreatment == "Rate" ? Round(l.Net * l.TaxRate / 100) : 0;
            l.Total = l.Net + l.Tax;
            Need(l.Net >= 0 && l.Total <= 1_000_000_000_000_000m, "AMOUNT_OUT_OF_RANGE", 400);
        }
        d.Total = d.Lines.Sum(x => x.Total) + d.Fee + Round(d.Fee * d.FeeTaxRate / 100);
        Need(d.Total <= 1_000_000_000_000_000m, "AMOUNT_OUT_OF_RANGE", 400);
    }

    private void Fill(SalesDocument d, SaveSalesRequest r)
    {
        Need(r.Lines.Length <= 100 && (Cash(d) || r.Lines.Length > 0), "LINES_REQUIRED", 400);
        Need(r.Market is "Domestic" or "International" && r.Currency is "VND" or "USD" or "EUR", "TERMS_INVALID", 400);
        Need(
            r.DocumentDiscount >= 0 && r.Fee >= 0 && r.FeeTaxRate is >= 0 and <= 100 && r.PaidAmount >= 0,
            "AMOUNT_OUT_OF_RANGE",
            400
        );
        Need(
            new[] { r.DocumentDiscount, r.Fee, r.PaidAmount }.All(x => Math.Round(x, r.Currency == "VND" ? 0 : 2) == x),
            "CURRENCY_PRECISION_INVALID",
            400
        );
        Need(r.ApprovalMode is "Sequential" or "All" or "Any", "APPROVAL_INVALID", 400);
        Need(
            d.Kind != "Contract"
                || r.EffectiveFrom is not null && r.EffectiveUntil is not null && r.EffectiveUntil >= r.EffectiveFrom,
            "CONTRACT_DATES_INVALID",
            400
        );
        d.EffectiveFrom = d.Kind == "Contract" ? r.EffectiveFrom : null;
        d.EffectiveUntil = d.Kind == "Contract" ? r.EffectiveUntil : null;
        d.Market = r.Market;
        d.Currency = r.Currency;
        d.ValidUntil = d.Kind == "Contract" ? null : r.ValidUntil;
        d.NeededOn = r.NeededOn;
        d.ShipByOn = Commercial(d) ? r.ShipByOn : null;
        if (d.Kind == "Quotation")
            FillQuotationDelivery(d, r);
        if (d.Kind == "Order" && BuyerDeliveryDraft(d))
            d.RequestedDeliveryOn = r.RequestedDeliveryOn ?? r.NeededOn;
        Need(
            r.ExchangeRate == null
                || r.ExchangeRate is > 0 and <= 1_000_000_000m
                    && Math.Round(r.ExchangeRate.Value, 6) == r.ExchangeRate.Value,
            "EXCHANGE_RATE_INVALID",
            400
        );
        d.ExchangeRate = r.Currency == "VND" ? 1 : r.ExchangeRate;
        d.ExchangeRateDate = r.ExchangeRateDate;
        d.ExchangeRateSource = r.ExchangeRateSource.Trim();
        d.DeliveryMethod = r.DeliveryMethod.Trim();
        d.Destination = r.Destination.Trim();
        d.Incoterm = r.Incoterm.Trim();
        d.IncotermPlace = r.IncotermPlace.Trim();
        d.PaymentScheduleJson =
            Commercial(d) && r.PaymentScheduleTerms != null ? JsonSerializer.Serialize(r.PaymentScheduleTerms) : "";
        d.PaymentApplicationsJson = Cash(d) ? JsonSerializer.Serialize(r.PaymentApplications) : "";
        d.PaymentDate = Cash(d) ? r.PaymentDate : null;
        d.PaymentTerms = r.PaymentTerms.Trim();
        d.Packaging = r.Packaging.Trim();
        d.Notes = r.Notes.Trim();
        d.InternalNotes = r.InternalNotes.Trim();
        d.ExternalReference = r.ExternalReference.Trim();
        d.Issuer = r.Issuer.Trim();
        d.RelatedReturnId = r.RelatedReturnId;
        var sourceAmounts =
            d.SourceId != null && (!Commercial(d) || d.BuyerPlacedOrder && !d.SellerEditingProposal) && !Cash(d);
        d.DocumentDiscount = sourceAmounts ? 0 : r.DocumentDiscount;
        d.Fee = sourceAmounts ? 0 : r.Fee;
        d.FeeTaxRate = r.FeeTaxRate;
        d.PaidAmount = r.PaidAmount;
        d.ApprovalMode = r.ApprovalMode;
        var old = d.Lines.ToArray();
        db.RemoveRange(old);
        d.Lines.Clear();
        foreach (var l in Cash(d) ? [] : r.Lines)
        {
            Need(
                !string.IsNullOrWhiteSpace(l.Name)
                    && l.Quantity is > 0 and <= 1_000_000_000m
                    && l.UnitPrice is >= 0 and <= 1_000_000_000m
                    && l.DiscountRate is >= 0 and <= 100
                    && l.TaxRate is >= 0 and <= 100
                    && l.TaxTreatment is "Unspecified" or "Rate" or "Exempt" or "NotDeclared"
                    && l.AcceptedQuantity >= 0
                    && l.RejectedQuantity >= 0
                    && l.AcceptedQuantity + l.RejectedQuantity <= l.Quantity,
                "LINE_INVALID",
                400
            );
            Need(l.TaxTreatment == "Rate" || l.TaxRate == 0, "TAX_TREATMENT_INVALID", 400);
            Need(
                SalesTaxCodes.Matches(l.TaxCode.Trim().ToUpperInvariant(), l.TaxTreatment, l.TaxRate),
                "TAX_CODE_MISMATCH",
                400
            );
            Need(
                new[]
                {
                    l.Quantity,
                    l.UnitPrice,
                    l.DiscountRate,
                    l.TaxRate,
                    l.AcceptedQuantity,
                    l.RejectedQuantity,
                }.All(x => Math.Round(x, 6) == x),
                "DECIMAL_PRECISION_INVALID",
                400
            );
            var item = new SalesLine
            {
                DocumentId = d.Id,
                Position = d.Lines.Count,
                SourceLineId = l.SourceLineId,
                ProductId = l.ProductId,
                Name = l.Name.Trim(),
                Unit = l.Unit,
                Quantity = l.Quantity,
                Specifications = l.Specifications.Trim(),
                Lot = l.Lot.Trim(),
                Warehouse = l.Warehouse.Trim(),
                UnitPrice = l.UnitPrice,
                DiscountRate = l.DiscountRate,
                TaxCode = l.TaxCode.Trim().ToUpperInvariant(),
                TaxTreatment = l.TaxTreatment,
                TaxRate = l.TaxRate,
                AcceptedQuantity = l.AcceptedQuantity,
                RejectedQuantity = l.RejectedQuantity,
            };
            d.Lines.Add(item);
            db.Add(item);
        }
        Calculate(d);
    }

    private void RemovePlannedApprovers(SalesDocument d)
    {
        var placeholders = d.Approvals.Where(x => x.Round == 0).ToArray();
        db.RemoveRange(placeholders);
        foreach (var placeholder in placeholders)
            d.Approvals.Remove(placeholder);
    }

    public async Task<SalesDocumentResponse> SaveAsync(Guid actor, Guid? id, SaveSalesRequest r, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var payload = new { id, request = r };
        var replay = await Replay(actor, r.RequestKey, payload, ct);
        if (replay is not null)
            return await GetAsync(actor, replay.Value, ct);
        SalesDocument d;
        if (id is not null)
        {
            d = await Owned(actor, id.Value, ct);
            Need((await Actions(d, actor, ct)).Contains("Edit"), "DOCUMENT_LOCKED");
            Need(r.ExpectedVersion == Convert.ToBase64String(d.RowVersion), "REQUEST_CHANGED");
            Need(d.Kind == r.Kind && d.SourceId == r.SourceId && d.RfqId == r.RfqId, "SOURCE_IMMUTABLE", 400);
            Need(!await Dependents(d.Id).AnyAsync(x => x.State != "Cancelled", ct), "DOCUMENT_HAS_DEPENDENCIES");
            if (ChangesRequested(d))
                d.State = "ChangesRequested";
        }
        else
        {
            Need(Kinds.Contains(r.Kind), "DOCUMENT_KIND_INVALID", 400);
            var rfq = await db.Rfqs.Include(x => x.Seller).SingleOrDefaultAsync(x => x.Id == r.RfqId, ct);
            Need(rfq is not null && rfq.Kind != "Sample", "RFQ_NOT_FOUND", 404);
            var role = await Role(actor, rfq!.Seller.OwnerUserId, ct);
            Need(
                role is not null
                    || actor == rfq.BuyerId
                        && r.Kind is "Receipt" or "Inspection" or "Payment" or "Advance" or "Return" or "Order",
                "SALES_FORBIDDEN",
                403
            );
            Need(
                r.Kind != "Payment" || actor == rfq.BuyerId || role is "Owner" or "Approver",
                "PAYMENT_BUYER_REQUIRED",
                403
            );
            Need(rfq.Seller.Status != SellerProfileStatus.Suspended || SettlementKind(r.Kind), "SELLER_SUSPENDED", 403);
            if (r.Kind == "Quotation")
            {
                Need(r.SourceId is null && rfq.Status is "Open" or "Submitted" or "Responded", "SOURCE_UNAVAILABLE");
                await RequireNewQuotationChain(rfq.Id, ct);
            }
            else
                Need(r.SourceId is not null, "SOURCE_REQUIRED", 400);
            d = new()
            {
                OrganizationId = rfq.Seller.OwnerUserId,
                BuyerId = rfq.BuyerId,
                SellerProfileId = rfq.SellerProfileId,
                RfqId = rfq.Id,
                BuyerPlacedOrder = r.Kind == "Order" && actor == rfq.BuyerId,
                Kind = r.Kind,
                SourceId = r.SourceId,
                BuyerName = await BuyerBusinessName(rfq.BuyerId, rfq.BuyerName, ct),
                SellerName = rfq.SellerName,
                CreatedAt = Now,
                UpdatedAt = Now,
                RfqRevision = rfq.Revision,
            };
            d.RootId = d.Id;
            SalesNumberReservation? reservation = null;
            if (r.NumberReservationKey is Guid numberKey)
            {
                Need(r.Kind is "Quotation" or "Contract", "NUMBER_RESERVATION_INVALID", 400);
                reservation = await db.Set<SalesNumberReservation>()
                    .SingleOrDefaultAsync(x => x.ActorId == actor && x.Key == numberKey, ct);
                Need(
                    reservation != null
                        && reservation.OrganizationId == d.OrganizationId
                        && reservation.RfqId == d.RfqId
                        && reservation.Kind == r.Kind
                        && reservation.DocumentId == null,
                    "NUMBER_RESERVATION_INVALID",
                    409
                );
            }
            d.Number = reservation?.Number ?? await NextSalesNumber(d.OrganizationId, d.Kind, ct);
            db.Add(d);
            if (reservation != null)
                reservation.DocumentId = d.Id;
        }
        Fill(d, r);
        if (d.Kind == "Return")
        {
            Need(r.ReturnTreatment is "Refund" or "Replacement", "TERMS_INVALID", 400);
            Event(d, actor, "ReturnTreatment", r.ReturnTreatment);
        }
        if (actor == d.BuyerId)
        {
            d.InternalNotes = "";
            foreach (var l in d.Lines)
                l.Warehouse = "";
        }
        if (d.Kind == "Quotation")
            foreach (var product in d.Lines.Where(x => x.ProductId != null))
                Need(
                    await db.Products.AnyAsync(
                        x => x.Id == product.ProductId && x.SellerProfileId == d.SellerProfileId,
                        ct
                    ),
                    "PRODUCT_UNAVAILABLE",
                    400
                );
        Need(!d.BuyerPlacedOrder || r.AdditionalSourceIds.Length == 0, "SOURCE_MISMATCH", 400);
        await SetSources(d, actor, r.AdditionalSourceIds, ct);
        if (d.Kind == "Order")
        {
            if (!HasQuotationDelivery(d))
                d.RequestedDeliveryOn = null;
            else if (BuyerDeliveryDraft(d))
                Need(
                    d.RequestedDeliveryOn == null || d.RequestedDeliveryOn >= ShipmentToday(d),
                    "REQUESTED_DELIVERY_PAST",
                    400
                );
            await CheckBuyerPaymentRestriction(d, ct);
        }
        await SetAllocations(d, r.Allocations, ct);
        if (ScheduleTerms(d) is { } scheduleTerms)
            ValidateSchedule(scheduleTerms, d.Total, d.Currency);
        if (Cash(d))
            await ValidatePaymentApplications(d, ct);
        await InvalidateCompletionForAdjustment(d, actor, ct);
        RemovePlannedApprovers(d);
        Event(
            d,
            actor,
            id is null ? "Create" : "Save",
            d.Kind == "Quotation" ? r.ActionMessage.Trim() : "",
            !BuyerDraft(d) && d.Kind != "Refund" && !d.BuyerPlacedOrder
        );
        Remember(actor, r.RequestKey, payload, d.Id);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await GetAsync(actor, d.Id, ct);
    }

    private async Task CheckAncestors(SalesDocument d, CancellationToken ct)
    {
        // Recording an actual cash receipt must remain possible after an order is closed.
        if (Cash(d) || d.Kind is "Return" or "Credit" or "Receipt" or "Inspection" or "Invoice")
            return;
        if (d.Kind == "Order")
            foreach (var linked in await CurrentSources(d.Id, ct))
            {
                var source = await Full.SingleAsync(x => x.Id == linked.SourceId, ct);
                Need(
                    (
                        source.State == "Accepted"
                        || d.BuyerPlacedOrder && source.Kind == "Quotation" && source.State == "Published"
                    )
                        && EffectiveOrderSource(source)
                        && !source.Holds.Any(x => x.Active),
                    "SOURCE_UNAVAILABLE"
                );
            }
        var current = d;
        var visited = new HashSet<Guid>();
        while (current.SourceId is Guid parent)
        {
            Need(visited.Add(parent), "SOURCE_CYCLE");
            current = await Full.SingleAsync(x => x.Id == parent, ct);
            Need(
                current.State is not ("Cancelled" or "Superseded") && !current.Holds.Any(x => x.Active),
                "SOURCE_UNAVAILABLE"
            );
            // Closing a quotation/contract stops NEW commitments; existing accepted orders remain executable.
            if (current.Id == d.SourceId || current.Kind == "Order")
                Need(current.State != "Closed", "SOURCE_UNAVAILABLE");
            if (current.Id == d.SourceId && d.Kind is "Order" or "Contract")
                Need(!Expired(current), "SOURCE_UNAVAILABLE");
            if (current.Id == d.SourceId && d.Kind == "Order")
                Need(EffectiveOrderSource(current), "SOURCE_UNAVAILABLE");
        }
    }

    public async Task<SalesDocumentResponse> ActAsync(Guid actor, Guid id, SalesActionRequest r, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var payload = new { id, request = r };
        var replay = await Replay(actor, r.RequestKey, payload, ct);
        if (replay is not null)
            return await GetAsync(actor, replay.Value, ct);
        var d = await Owned(actor, id, ct);
        Need(r.ExpectedVersion == Convert.ToBase64String(d.RowVersion), "REQUEST_CHANGED");
        if (d.Kind == "Quotation" && r.Action is "Submit" or "Publish" or "SendQuote")
            await CheckRfqDeadline(d, ct);
        Need((await Actions(d, actor, ct)).Contains(r.Action), "SALES_ACTION_FORBIDDEN", 403);
        var seller = await db.SellerProfiles.SingleAsync(x => x.Id == d.SellerProfileId, ct);
        Need(
            seller.Status != SellerProfileStatus.Suspended
                || r.Action
                    is "Message"
                        or "Close"
                        or "Cancel"
                        or "Finalize"
                        or "RejectShipmentCancellation"
                        or "WithdrawShipmentCancellation"
                        or "EscalateShipmentCancellation"
                || r.Action is "Confirm" or "SubmitPayment" && SettlementKind(d.Kind),
            "SELLER_SUSPENDED",
            403
        );
        if (r.Action == "Message")
            Need(r.Message.Trim().Length > 0, "MESSAGE_REQUIRED", 400);
        if (
            r.Action
            is "Return"
                or "Unapprove"
                or "Decline"
                or "RequestChange"
                or "Close"
                or "RejectShipmentCancellation"
                or "Reopen"
                or "Hold"
                or "Release"
        )
            Need(r.Message.Trim().Length >= 3, "REASON_REQUIRED", 400);
        var action = r.Action;
        if (action is "Submit" or "Publish" or "SendQuote" or "PlaceOrder" or "ConfirmOrder" or "Accept")
        {
            if (d.Kind == "Quotation")
                Need(
                    await db.Rfqs.AnyAsync(
                        x =>
                            x.Id == d.RfqId
                            && x.Revision == d.RfqRevision
                            && (
                                x.Status == "Open"
                                || x.Status == "Submitted"
                                || x.Status == "Responded"
                                || (r.Action == "Accept" || r.Action == "PlaceOrder") && x.Status == "Closed"
                            ),
                        ct
                    ),
                    "RFQ_REVISION_CHANGED",
                    409
                );
            if (d.Kind == "Contract")
                Need(
                    d.EffectiveFrom is not null && d.EffectiveUntil is not null && d.EffectiveUntil >= d.EffectiveFrom,
                    "CONTRACT_DATES_INVALID",
                    400
                );
            Need(
                (d.Kind == "Contract" ? !Expired(d) : d.ValidUntil > Now)
                    && d.PaymentTerms.Length > 0
                    && d.Destination.Length > 0
                    && d.Lines.All(x => x.UnitPrice > 0 && x.TaxTreatment != "Unspecified"),
                "COMMERCIAL_TERMS_REQUIRED",
                400
            );
            Need(
                d.Incoterm.Length == 0
                    || new[] { "EXW", "FCA", "CPT", "CIP", "DAP", "DPU", "DDP", "FAS", "FOB", "CFR", "CIF" }.Contains(
                        d.Incoterm
                    )
                        && d.IncotermPlace.Length > 0,
                "INCOTERM_INVALID",
                400
            );
        }
        if (action is "Submit" or "Confirm" or "Accept" or "PlaceOrder" or "ConfirmOrder")
            await CheckAncestors(d, ct);
        if (d.Kind == "Quotation" && action is "SendQuote" or "Publish")
            RequireQuotationDelivery(d);
        if (d.Kind == "Order" && action is "Submit" or "PlaceOrder" or "ConfirmOrder" or "Accept")
        {
            await RequireCommission(d, ct);
            await CheckBuyerPaymentRestriction(d, ct);
            if (action != "PlaceOrder")
                RequireShipmentDeadline(d, action == "ConfirmOrder" ? r.ShipByOn : d.ShipByOn);
        }
        switch (r.Action)
        {
            case "ReturnPayment":
                Need(r.Message.Trim().Length >= 3, "REASON_REQUIRED", 400);
                d.State = "Draft";
                break;
            case "SubmitDocument":
                if (Cash(d))
                    Need(
                        await db.Set<SalesAttachment>().AnyAsync(x => x.DocumentId == d.Id && x.Shared, ct),
                        "PAYMENT_EVIDENCE_REQUIRED",
                        400
                    );
                if (d.SourceId is Guid documentSource)
                    await SourceCheck(d, await Full.SingleAsync(x => x.Id == documentSource, ct), ct);
                if (d.Kind != "Return")
                    Need(d.ExternalReference.Length > 0 && d.Issuer.Length > 0, "EXTERNAL_REFERENCE_REQUIRED", 400);
                if (Cash(d))
                {
                    await ValidateAllocations(d, ct);
                    await ValidatePaymentApplications(d, ct);
                }
                if (Cash(d) && r.Action == "Confirm")
                {
                    d.PaymentDate =
                        r.OccurredOn
                        ?? d.PaymentDate
                        ?? PaymentScheduleCalculator.Date(Now, ScheduleTerms((await OrderFor(d, ct)) ?? d));
                    await ValidatePaymentApplications(d, ct);
                }
                d.State = "Approved";
                break;
            case "SubmitPayment":
                Need(
                    await db.Set<SalesAttachment>().AnyAsync(x => x.DocumentId == d.Id && x.Shared, ct),
                    "PAYMENT_EVIDENCE_REQUIRED",
                    400
                );
                if (d.SourceId is Guid paymentSource)
                    await SourceCheck(d, await Full.SingleAsync(x => x.Id == paymentSource, ct), ct);
                await ValidateAllocations(d, ct);
                await ValidatePaymentApplications(d, ct);
                d.State = "Approved";
                break;
            case "Submit":
                foreach (var approval in d.Approvals)
                    approval.Active = false;
                d.State = "Approved";
                break;
            case "SendQuote":
                foreach (var approval in d.Approvals)
                    approval.Active = false;
                Event(d, actor, "OwnerAuthorized", "Owner authorized publication", true);
                goto case "Publish";
            case "Publish":
                Need(
                    !await db.Set<SalesDocument>()
                        .AnyAsync(
                            x =>
                                x.RfqId == d.RfqId
                                && x.Kind == "Quotation"
                                && x.RootId != d.RootId
                                && (x.State == "Published" || x.State == "Accepted"),
                            ct
                        ),
                    "RFQ_QUOTATION_EXISTS"
                );
                var siblings = await db.Set<SalesDocument>()
                    .Where(x => x.RootId == d.RootId && x.Id != d.Id && x.State != "Cancelled")
                    .ToArrayAsync(ct);
                Need(!siblings.Any(x => x.State == "Accepted"), "DOCUMENT_HAS_DEPENDENCIES");
                var siblingIds = siblings.Select(x => x.Id).ToArray();
                Need(
                    !await ReservedDocuments.AnyAsync(
                        x => x.SourceId != null && siblingIds.Contains(x.SourceId.Value) && x.State != "Cancelled",
                        ct
                    ),
                    "DOCUMENT_HAS_DEPENDENCIES"
                );
                foreach (
                    var sibling in siblings.Where(x => x.State is "Published" or "Approved" or "Declined" or "Closed")
                )
                    sibling.State = "Superseded";
                var publicationParties = await PartyNames(d, ct);
                d.BuyerName = publicationParties.Buyer;
                d.SellerName = publicationParties.Seller;
                d.State = "Published";
                d.PublicationJson = JsonSerializer.Serialize(
                    new
                    {
                        d.Number,
                        d.Revision,
                        d.BuyerName,
                        d.SellerName,
                        d.Currency,
                        d.ValidUntil,
                        d.EffectiveFrom,
                        d.EffectiveUntil,
                        d.Destination,
                        d.PaymentTerms,
                        PaymentScheduleTerms = ScheduleTerms(d),
                        d.DeliveryMethod,
                        DeliveryMode = QuotationDeliveryMode(d),
                        QuotedDeliveryOn = QuotationDeliveryDate(d),
                        d.DeliveryLeadDays,
                        d.LimitOrderQuantity,
                        d.Incoterm,
                        d.IncotermPlace,
                        d.Packaging,
                        d.Notes,
                        d.Total,
                        Lines = d.Lines.Select(l => new
                        {
                            l.Name,
                            l.Unit,
                            l.Quantity,
                            l.Specifications,
                            l.UnitPrice,
                            l.Discount,
                            l.TaxCode,
                            l.TaxTreatment,
                            l.TaxRate,
                            l.Tax,
                            l.Total,
                        }),
                    }
                );
                break;
            case "PlaceOrder":
                Need(d.BuyerPlacedOrder && !d.SellerEditingProposal, "SALES_ACTION_FORBIDDEN", 403);
                foreach (var link in await CurrentSources(d.Id, ct))
                {
                    var quote = await Full.SingleAsync(x => x.Id == link.SourceId, ct);
                    if (quote.State == "Published")
                    {
                        quote.State = "Accepted";
                        Event(quote, actor, "Accept", "Buyer placed an order from this quotation");
                    }
                }
                d.State = "AwaitingSeller";
                await SetSources(d, actor, [], ct);
                Need(
                    d.RequestedDeliveryOn == null || d.RequestedDeliveryOn >= ShipmentToday(d),
                    "REQUESTED_DELIVERY_PAST",
                    400
                );
                break;
            case "ConfirmOrder":
                AgreeDeliveryDate(d, actor, r.ShipByOn!.Value);
                await ApplyLateShipmentDiscount(d, actor, ct);
                d.State = "Accepted";
                if (ScheduleTerms(d) != null)
                    d.PaymentScheduleRevision = 1;
                break;
            case "ProposeChange":
                Need(r.Message.Trim().Length >= 3, "REASON_REQUIRED", 400);
                d.SellerEditingProposal = true;
                d.State = "Draft";
                break;
            case "Accept":
                Need(!d.Holds.Any(x => x.Active), "DOCUMENT_ON_HOLD");
                d.State = "Accepted";
                if (d.Kind == "Order")
                {
                    AgreeDeliveryDate(d, actor, d.ShipByOn!.Value);
                    await ApplyLateShipmentDiscount(d, actor, ct);
                    if (ScheduleTerms(d) != null)
                        d.PaymentScheduleRevision = 1;
                }
                break;
            case "Decline":
                d.State = "Declined";
                if (d.Kind is "Order" or "Contract")
                {
                    d.DirectQuotationRootId = null;
                    foreach (var l in await CurrentSources(d.Id, ct))
                        l.Active = false;
                }
                break;
            case "RequestChange":
                if (d.Kind is "Contract" or "Order")
                    d.State = "ChangesRequested";
                Event(d, actor, "ChangeRequested", r.Message);
                break;
            case "Confirm":
                Need(!d.Holds.Any(x => x.Active), "DOCUMENT_ON_HOLD");
                if (SellerRecordedPayment(d))
                    Need(d.ExternalReference.Length > 0 && d.Issuer.Length > 0, "EXTERNAL_REFERENCE_REQUIRED", 400);
                if (Cash(d))
                    Need(
                        await db.Set<SalesAttachment>().AnyAsync(x => x.DocumentId == d.Id && x.Shared, ct),
                        "PAYMENT_EVIDENCE_REQUIRED",
                        400
                    );
                if (d.SourceId is Guid sourceId)
                    await SourceCheck(d, await Full.SingleAsync(x => x.Id == sourceId, ct), ct);
                if (d.Kind is "Issue" or "Invoice" or "Advance" or "Refund" or "Credit")
                    Need(d.ExternalReference.Length > 0 && d.Issuer.Length > 0, "EXTERNAL_REFERENCE_REQUIRED", 400);
                if (d.Kind == "Delivery")
                    await RecordShipment(d, actor, r.OccurredOn, ct);
                await CheckExternalReference(d, ct);
                if (Cash(d))
                {
                    await ValidateAllocations(d, ct);
                    await ValidatePaymentApplications(d, ct);
                }
                if (Cash(d) && r.Action == "Confirm")
                {
                    d.PaymentDate =
                        r.OccurredOn
                        ?? d.PaymentDate
                        ?? PaymentScheduleCalculator.Date(Now, ScheduleTerms((await OrderFor(d, ct)) ?? d));
                    await ValidatePaymentApplications(d, ct);
                }
                d.State = "Confirmed";
                break;
            case "AcknowledgeDelivery":
                var receivingOrder = await OrderFor(d, ct);
                Need(receivingOrder != null && receivingOrder.CompletedAt == null, "DOCUMENT_LOCKED");
                var receiptToday = PaymentScheduleCalculator.Date(Now, ScheduleTerms(receivingOrder!));
                var receivedOn = r.OccurredOn ?? receiptToday;
                var earliestReceipt = PaymentScheduleCalculator.Date(
                    receivingOrder!
                        .Events.Where(e => e.Action is "Accept" or "ConfirmOrder")
                        .Select(e => e.CreatedAt)
                        .DefaultIfEmpty(receivingOrder.CreatedAt)
                        .Min(),
                    ScheduleTerms(receivingOrder)
                );
                Need(receivedOn >= earliestReceipt && receivedOn <= receiptToday, "PAYMENT_DATE_INVALID", 400);
                await ReceiveDelivery(d, actor, r.ReceiptLines, receivedOn, ct);
                Event(receivingOrder!, actor, "GoodsReceiptRecorded", d.Number, true);
                break;
            case "Hold":
                var newHold = new SalesHold
                {
                    DocumentId = d.Id,
                    CreatedBy = actor,
                    Reason = r.Message.Trim(),
                };
                d.Holds.Add(newHold);
                db.Add(newHold);
                break;
            case "Release":
                var hold = d.Holds.SingleOrDefault(x => x.Id == r.HoldId && x.Active);
                Need(hold is not null, "HOLD_NOT_FOUND", 404);
                Need(hold!.CaseId == null, "CASE_RESOLUTION_REQUIRED");
                hold.Active = false;
                break;
            case "RejectShipmentCancellation":
            case "WithdrawShipmentCancellation":
                break;
            case "EscalateShipmentCancellation":
                await RecordShipmentCancellationEscalation(d, actor, r.Message, ct);
                break;
            case "Close":
                Need(!d.Holds.Any(x => x.Active), "DOCUMENT_ON_HOLD");
                if (d.Kind == "Order")
                    Need(
                        PendingOrderChange(d) == null && d.PaymentScheduleProposalJson.Length == 0,
                        "ORDER_CHANGE_PENDING"
                    );
                if (d.Kind == "Invoice")
                    Need((await Balance(d, ct)).Outstanding == 0, "INVOICE_BALANCE_REMAINS");
                var overdueShipment =
                    d.Kind == "Order" && d.ShipByOn < PaymentScheduleCalculator.Date(Now, ScheduleTerms(d));
                var shipmentCancellation = PendingShipmentCancellation(d);
                var pendingChildren = Dependents(d.Id)
                    .Where(x =>
                        (x.State == "Draft" || x.State == "PendingApproval")
                        && (
                            d.Kind != "Order"
                            || x.Kind != "Invoice"
                                && x.Kind != "Issue"
                                && x.Kind != "Credit"
                                && x.Kind != "Receipt"
                                && x.Kind != "Inspection"
                        )
                    );
                Need(
                    !await pendingChildren.AnyAsync(
                        x => !overdueShipment || actor != d.BuyerId || x.Kind != "Delivery",
                        ct
                    ),
                    "DOCUMENT_HAS_PENDING_CHILDREN"
                );
                if (overdueShipment && actor == d.BuyerId)
                {
                    var docs = await OrderDocuments(d, ct);
                    var progress = Progress(d, docs);
                    var money = await OrderMoney(d, ct, documents: docs);
                    var schedule = PaymentScheduleCalculator.Calculate(d, docs, progress, money, Now);
                    if (ShipmentDeadlineStatus(d, progress, schedule) == "ShipmentOverdue")
                    {
                        action = "ShipmentCancellationRequested";
                        break;
                    }
                }
                if (shipmentCancellation != null)
                {
                    if (shipmentCancellation.Action == "CloseRequested")
                        Need(await ClosureConsent(d, actor, ct, overdueShipment), "SHIPMENT_CANCELLATION_CHANGED");
                    action = "ShipmentCancellationConfirmed";
                }
                else if (d.Kind is "Order" or "Contract" && !await ClosureConsent(d, actor, ct, overdueShipment))
                {
                    Event(d, actor, "CloseRequested", r.Message);
                    break;
                }
                if (d.Kind == "Order")
                    await ShortClose(d, ct);
                Event(d, actor, "ClosedFrom", d.State, true);
                d.State = "Closed";
                break;
            case "Finalize":
                await FinalizeOrder(d, actor, r.Message, ct);
                break;
            case "Reopen":
                Need(
                    !await Dependents(d.Id).AnyAsync(x => x.State != "Cancelled", ct)
                        || d.Kind is "Order" or "Contract",
                    "DOCUMENT_HAS_DEPENDENCIES"
                );
                if (d.Kind == "Order")
                    Need(
                        !(await OrderDocuments(d, ct)).Any(x => x.Kind == "Credit" && x.RelatedReturnId == null),
                        "CLOSED_QUANTITY_ALREADY_CREDITED"
                    );
                var before = d
                    .Events.Where(x => x.Action == "ClosedFrom")
                    .OrderByDescending(x => x.CreatedAt)
                    .FirstOrDefault()
                    ?.Message;
                Need(before is not null, "DOCUMENT_STATE_INVALID");
                d.State = before!;
                foreach (var l in d.Lines)
                    l.ClosedQuantity = 0;
                break;
            case "Cancel":
                Need(!await Dependents(d.Id).AnyAsync(x => x.State != "Cancelled", ct), "DOCUMENT_HAS_DEPENDENCIES");
                foreach (var link in await CurrentSources(d.Id, ct))
                    link.Active = false;
                d.State = "Cancelled";
                break;
            case "Revise":
                Need(!await Dependents(d.Id).AnyAsync(x => x.State != "Cancelled", ct), "DOCUMENT_HAS_DEPENDENCIES");
                Need(
                    !await db.Set<SalesDocument>()
                        .AnyAsync(
                            x =>
                                x.RootId == d.RootId
                                && x.Id != d.Id
                                && (x.State == "Draft" || x.State == "PendingApproval" || x.State == "Approved"),
                            ct
                        ),
                    "REVISION_ALREADY_EXISTS"
                );
                var revisionParties = await PartyNames(d, ct);
                var copy = new SalesDocument
                {
                    OrganizationId = d.OrganizationId,
                    BuyerId = d.BuyerId,
                    SellerProfileId = d.SellerProfileId,
                    RfqId = d.RfqId,
                    RootId = d.RootId,
                    BuyerName = revisionParties.Buyer,
                    SellerName = revisionParties.Seller,
                    Kind = d.Kind,
                    Number = d.Number,
                    Revision =
                        await db.Set<SalesDocument>().Where(x => x.RootId == d.RootId).MaxAsync(x => x.Revision, ct)
                        + 1,
                    CreatedAt = Now,
                    RfqRevision = await db.Rfqs.Where(x => x.Id == d.RfqId).Select(x => x.Revision).SingleAsync(ct),
                };
                Fill(
                    copy,
                    new SaveSalesRequest
                    {
                        Market = d.Market,
                        Currency = d.Currency,
                        ValidUntil = d.ValidUntil,
                        EffectiveFrom = d.EffectiveFrom,
                        EffectiveUntil = d.EffectiveUntil,
                        Destination = d.Destination,
                        PaymentTerms = d.PaymentTerms,
                        PaymentScheduleTerms = ScheduleTerms(d),
                        ExchangeRate = d.ExchangeRate,
                        ExchangeRateDate = d.ExchangeRateDate,
                        ExchangeRateSource = d.ExchangeRateSource,
                        NeededOn = d.NeededOn,
                        ShipByOn = d.ShipByOn,
                        DeliveryMode = d.DeliveryMode,
                        QuotedDeliveryOn = d.QuotedDeliveryOn,
                        DeliveryLeadDays = d.DeliveryLeadDays,
                        LimitOrderQuantity = d.LimitOrderQuantity,
                        DeliveryMethod = d.DeliveryMethod,
                        Incoterm = d.Incoterm,
                        IncotermPlace = d.IncotermPlace,
                        Packaging = d.Packaging,
                        Notes = d.Notes,
                        InternalNotes = d.InternalNotes,
                        DocumentDiscount = d.DocumentDiscount,
                        Fee = d.Fee,
                        FeeTaxRate = d.FeeTaxRate,
                        ApprovalMode = d.ApprovalMode,
                        Lines = d
                            .Lines.Select(l => new SalesLineInput
                            {
                                ProductId = l.ProductId,
                                Name = l.Name,
                                Unit = l.Unit,
                                Quantity = l.Quantity,
                                Specifications = l.Specifications,
                                UnitPrice = l.UnitPrice,
                                DiscountRate = l.DiscountRate,
                                TaxCode = l.TaxCode,
                                TaxRate = l.TaxRate,
                                TaxTreatment = l.TaxTreatment,
                            })
                            .ToArray(),
                    }
                );
                if (d.State == "Draft")
                {
                    d.State = "Superseded";
                    Event(d, actor, "ReplacedDraft", copy.Id.ToString(), true);
                }
                db.Add(copy);
                Event(copy, actor, "RevisedFrom", d.Id.ToString(), true);
                Event(copy, actor, "Revise", r.Message.Trim(), true);
                Remember(actor, r.RequestKey, payload, copy.Id);
                await db.SaveChangesAsync(ct);
                await tx.CommitAsync(ct);
                return await GetAsync(actor, copy.Id, ct);
        }
        if (r.Action is not ("RequestChange" or "EscalateShipmentCancellation"))
            Event(
                d,
                actor,
                action,
                r.Message.Trim(),
                r.Action is "Submit" or "Approve" or "Return" or "Unapprove" or "Hold" or "Release"
            );
        Remember(actor, r.RequestKey, payload, d.Id);
        await db.SaveChangesAsync(ct);
        if (r.Action == "AcknowledgeDelivery" || r.Action == "Close" && d.Kind == "Order" && d.State == "Closed")
        {
            if (await OrderFor(d, ct) is { } receivedOrder)
                await RecordFullReceiptMilestone(receivedOrder, actor, ct);
            await db.SaveChangesAsync(ct);
        }
        if (r.Action == "Confirm" && Cash(d) || r.Action == "Finalize" && d.Kind == "Order")
        {
            await SyncCommissions(d, ct);
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
        return await GetAsync(actor, d.Id, ct);
    }

    public async Task<IReadOnlyList<SalesTeamResponse>> TeamAsync(Guid actor, CancellationToken ct)
    {
        var myOrgs = db.Set<SalesTeamMember>()
            .Where(x => x.UserId == actor && x.Active && x.Accepted)
            .Select(x => x.OrganizationId);
        var rows = await db.Set<SalesTeamMember>()
            .Where(x => x.OrganizationId == actor || x.UserId == actor || myOrgs.Contains(x.OrganizationId))
            .ToArrayAsync(ct);
        var orgs = rows.Where(x => x.UserId == actor && x.Active && x.Accepted)
            .Select(x => x.OrganizationId)
            .Append(actor)
            .Distinct()
            .ToArray();
        var owners = await db
            .Users.Where(x => orgs.Contains(x.Id))
            .Select(x => new SalesTeamResponse(x.Id, x.Id, x.CompanyName ?? x.DisplayName, "Owner", true, true))
            .ToArrayAsync(ct);
        return owners
            .Concat(
                rows.Select(x => new SalesTeamResponse(
                    x.OrganizationId,
                    x.UserId,
                    x.Name,
                    x.Role,
                    x.Accepted,
                    x.Active
                ))
            )
            .ToArray();
    }

    public async Task<IReadOnlyList<SalesTeamResponse>> InviteAsync(
        Guid actor,
        SalesTeamRequest r,
        CancellationToken ct
    )
    {
        Need(
            r.OrganizationId == actor && await db.SellerProfiles.AnyAsync(x => x.OwnerUserId == actor, ct),
            "SALES_FORBIDDEN",
            403
        );
        var user = await db.Users.SingleOrDefaultAsync(x => x.NormalizedEmail == r.Email.ToUpperInvariant(), ct);
        Need(user is not null && user.Id != actor, "TEAM_ACCOUNT_UNAVAILABLE", 400);
        var row = await db.Set<SalesTeamMember>()
            .SingleOrDefaultAsync(x => x.OrganizationId == actor && x.UserId == user!.Id, ct);
        if (row is null)
        {
            row = new()
            {
                OrganizationId = actor,
                UserId = user!.Id,
                Name = user.CompanyName ?? user.DisplayName,
            };
            db.Add(row);
        }
        row.Role = r.Role;
        row.Active = r.Active;
        row.Accepted = false;
        await db.SaveChangesAsync(ct);
        return await TeamAsync(actor, ct);
    }

    public async Task<IReadOnlyList<SalesTeamResponse>> JoinAsync(Guid actor, Guid organization, CancellationToken ct)
    {
        var row = await db.Set<SalesTeamMember>()
            .SingleOrDefaultAsync(x => x.OrganizationId == organization && x.UserId == actor && x.Active, ct);
        Need(row is not null, "TEAM_INVITATION_NOT_FOUND", 404);
        row!.Accepted = true;
        await db.SaveChangesAsync(ct);
        return await TeamAsync(actor, ct);
    }

    public async Task<IReadOnlyList<SalesTeamResponse>> RevokeAsync(Guid actor, Guid user, CancellationToken ct)
    {
        var row = await db.Set<SalesTeamMember>()
            .SingleOrDefaultAsync(x => x.OrganizationId == actor && x.UserId == user, ct);
        Need(row is not null, "TEAM_INVITATION_NOT_FOUND", 404);
        row!.Active = false;
        row.Accepted = false;
        await db.SaveChangesAsync(ct);
        return await TeamAsync(actor, ct);
    }

    public async Task<SalesFileResponse> UploadAsync(
        Guid actor,
        Guid id,
        string name,
        string type,
        bool shared,
        byte[] bytes,
        CancellationToken ct,
        Guid? requestKey = null
    )
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var d = await Owned(actor, id, ct);
        var evidence =
            d.Kind == "Order" && await db.Set<SalesCase>().AnyAsync(x => x.OrderId == id && x.State != "Resolved", ct);
        Need(
            d.State != "Cancelled"
                && (
                    (await Actions(d, actor, ct)).Contains("Edit")
                    || evidence
                    || actor == d.BuyerId && SellerRecordedPayment(d) && Posted(d)
                    || d.Kind == "Contract" && d.State is "Approved" or "Accepted"
                ),
            "DOCUMENT_LOCKED"
        );
        Need(actor != d.BuyerId || shared, "SALES_FORBIDDEN", 403);
        Need(bytes.Length is > 4 and <= 5_000_000 && name.Length is > 0 and <= 200, "FILE_INVALID", 400);
        var valid =
            type == "application/pdf" && bytes.AsSpan(0, 4).SequenceEqual("%PDF"u8)
            || type == "image/png"
                && bytes.Length > 8
                && bytes.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })
            || type == "image/jpeg" && bytes[0] == 255 && bytes[1] == 216 && bytes[2] == 255;
        Need(valid, "FILE_INVALID", 400);
        if (requestKey is Guid key)
        {
            Need(key != Guid.Empty, "REQUEST_KEY_REQUIRED", 400);
            var previous = await db.Set<SalesAttachment>().SingleOrDefaultAsync(x => x.Id == key, ct);
            if (previous != null)
            {
                Need(
                    previous.DocumentId == id
                        && previous.Name == Path.GetFileName(name)
                        && previous.ContentType == type
                        && previous.Shared == shared
                        && previous.Content.AsSpan().SequenceEqual(bytes),
                    "REQUEST_KEY_REUSED"
                );
                return new(previous.Id, previous.Name, previous.Shared) { Size = previous.Content.Length };
            }
        }
        Need(await db.Set<SalesAttachment>().CountAsync(x => x.DocumentId == id, ct) < 10, "FILE_LIMIT", 400);
        var file = new SalesAttachment
        {
            Id = requestKey ?? Guid.NewGuid(),
            DocumentId = id,
            Name = Path.GetFileName(name),
            ContentType = type,
            Shared = shared,
            Content = bytes,
        };
        db.Add(file);
        Event(d, actor, "Attachment", shared ? file.Name : "Internal attachment", !shared);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(file.Id, file.Name, file.Shared) { Size = bytes.Length };
    }

    public async Task<SalesDocumentResponse> DeleteFileAsync(Guid actor, Guid id, Guid file, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var d = await Owned(actor, id, ct);
        Need((await Actions(d, actor, ct)).Contains("Edit"), "DOCUMENT_LOCKED");
        var attachment = await db.Set<SalesAttachment>()
            .SingleOrDefaultAsync(x => x.Id == file && x.DocumentId == id, ct);
        Need(attachment != null, "FILE_NOT_FOUND", 404);
        db.Remove(attachment!);
        Event(
            d,
            actor,
            "RemoveAttachment",
            attachment!.Shared ? attachment.Name : "Internal attachment",
            !attachment.Shared
        );
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return await GetAsync(actor, id, ct);
    }

    public async Task<(string Name, string Type, byte[] Content)> FileAsync(
        Guid actor,
        Guid id,
        Guid file,
        CancellationToken ct
    )
    {
        var d = await Owned(actor, id, ct);
        var role = await Role(actor, d.OrganizationId, ct);
        var f = await db.Set<SalesAttachment>()
            .SingleOrDefaultAsync(x => x.Id == file && x.DocumentId == id && (role != null || x.Shared), ct);
        Need(f is not null, "FILE_NOT_FOUND", 404);
        return (f!.Name, f.ContentType, f.Content);
    }
}
