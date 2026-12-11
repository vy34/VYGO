using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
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
}
