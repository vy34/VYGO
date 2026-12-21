using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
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
                    ? d.Issuer == "SePay Webhooks" ? "SePayWebhooks" : "SePayBankHub"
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
}
