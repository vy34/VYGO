using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private async Task RecordFullReceiptMilestone(SalesDocument order, Guid actor, CancellationToken ct)
    {
        if (order.Events.Any(e => e.Action == "FullReceiptMilestone"))
            return;
        var docs = await OrderDocuments(order, ct);
        if (Progress(order, docs).Any(l => l.Received + l.Closed < l.Ordered))
            return;
        var dates = docs.Where(d => Posted(d) && d.Kind is "Receipt" or "Delivery" && d.GoodsReceivedOn != null)
            .Select(d => d.GoodsReceivedOn!.Value)
            .ToArray();
        if (dates.Length == 0)
            return;
        var date = dates.Max();
        if (order.Lines.Any(l => l.ClosedQuantity > 0))
        {
            var closedAt = order
                .Events.Where(e => e.Action == "ClosedFrom")
                .Select(e => e.CreatedAt)
                .DefaultIfEmpty(order.CreatedAt)
                .Max();
            var closedOn = PaymentScheduleCalculator.Date(closedAt, ScheduleTerms(order));
            if (closedOn > date)
                date = closedOn;
        }
        Event(order, actor, "FullReceiptMilestone", date.ToString("yyyy-MM-dd"));
    }

    private async Task<bool> HasUnreceivedQuantity(SalesDocument delivery, CancellationToken ct)
    {
        var receipts = await Full.Where(r =>
                r.SourceId == delivery.Id && r.Kind == "Receipt" && (r.State == "Confirmed" || r.State == "Closed")
            )
            .ToArrayAsync(ct);
        return delivery.Lines.Any(l =>
            receipts.SelectMany(r => r.Lines).Where(r => r.SourceLineId == l.Id).Sum(r => r.Quantity) < l.Quantity
        );
    }

    // Called inside the existing action transaction and workflow lock. A retry cannot receive twice.
    private async Task ReceiveDelivery(
        SalesDocument delivery,
        Guid actor,
        GoodsReceiptInput[]? input,
        DateOnly receivedOn,
        CancellationToken ct
    )
    {
        var receipts = await Full.Where(r => r.SourceId == delivery.Id && r.Kind == "Receipt" && r.State != "Cancelled")
            .ToArrayAsync(ct);
        Need(receipts.All(Posted), "DOCUMENT_HAS_PENDING_CHILDREN");
        decimal Remaining(SalesLine line) =>
            line.Quantity
            - receipts.SelectMany(r => r.Lines).Where(r => r.SourceLineId == line.Id).Sum(r => r.Quantity);
        var receivingOrder = await OrderFor(delivery, ct);
        var shippedOn =
            RecordedShipment(delivery)?.ShippedOn
            ?? PaymentScheduleCalculator.Date(
                delivery
                    .Events.Where(e => e.Action == "Confirm")
                    .Select(e => e.CreatedAt)
                    .DefaultIfEmpty(delivery.CreatedAt)
                    .Min(),
                ScheduleTerms(receivingOrder!)
            );
        Need(receivedOn >= shippedOn, "RECEIPT_BEFORE_SHIPMENT", 400);
        if (input == null && receipts.Length == 0)
        {
            delivery.GoodsReceivedOn = receivedOn;
            return;
        }
        input ??= delivery
            .Lines.Where(l => Remaining(l) > 0)
            .Select(l => new GoodsReceiptInput(l.Id, Remaining(l), Remaining(l), 0))
            .ToArray();
        Need(
            input.Length is > 0 and <= 100
                && input.Select(l => l.LineId).Distinct().Count() == input.Length
                && input.All(l =>
                    delivery.Lines.Any(s => s.Id == l.LineId)
                    && l.Quantity > 0
                    && l.Quantity <= Remaining(delivery.Lines.Single(s => s.Id == l.LineId))
                    && l.AcceptedQuantity >= 0
                    && l.RejectedQuantity >= 0
                    && l.AcceptedQuantity + l.RejectedQuantity <= l.Quantity
                    && new[] { l.Quantity, l.AcceptedQuantity, l.RejectedQuantity }.All(q => Math.Round(q, 6) == q)
                ),
            "RECEIPT_QUANTITY_INVALID",
            400
        );
        var receipt = new SalesDocument
        {
            OrganizationId = delivery.OrganizationId,
            BuyerId = delivery.BuyerId,
            SellerProfileId = delivery.SellerProfileId,
            RfqId = delivery.RfqId,
            RfqRevision = delivery.RfqRevision,
            SourceId = delivery.Id,
            Kind = "Receipt",
            State = "Confirmed",
            Number = await NextSalesNumber(delivery.OrganizationId, "Receipt", ct),
            BuyerName = delivery.BuyerName,
            SellerName = delivery.SellerName,
            Currency = delivery.Currency,
            Market = delivery.Market,
            Destination = delivery.Destination,
            DeliveryMethod = delivery.DeliveryMethod,
            GoodsReceivedOn = receivedOn,
            CreatedAt = Now,
            UpdatedAt = Now,
        };
        receipt.RootId = receipt.Id;
        db.Add(receipt);
        foreach (var row in input)
        {
            var source = delivery.Lines.Single(l => l.Id == row.LineId);
            var line = new SalesLine
            {
                DocumentId = receipt.Id,
                SourceLineId = source.Id,
                ProductId = source.ProductId,
                Position = source.Position,
                Name = source.Name,
                Unit = source.Unit,
                Specifications = source.Specifications,
                UnitPrice = source.UnitPrice,
                DiscountRate = source.DiscountRate,
                TaxTreatment = source.TaxTreatment,
                TaxCode = source.TaxCode,
                TaxRate = source.TaxRate,
                Quantity = row.Quantity,
                AcceptedQuantity = row.AcceptedQuantity,
                RejectedQuantity = row.RejectedQuantity,
            };
            receipt.Lines.Add(line);
            db.Add(line);
        }
        await ApplySourceAmounts(receipt, delivery, ct);
        Event(receipt, actor, "Confirm", "Xác nhận hàng thực nhận / Actual goods received");
        // Retain delivery acknowledgement only when the entire shipment is accounted for.
        if (delivery.Lines.All(l => Remaining(l) == input.Where(r => r.LineId == l.Id).Sum(r => r.Quantity)))
            delivery.GoodsReceivedOn = receivedOn;
        if (input.Any(l => l.RejectedQuantity > 0))
        {
            var order = await OrderFor(delivery, ct);
            var dispute = new SalesCase
            {
                OrderId = order!.Id,
                OpenedBy = actor,
                Reason = "Hàng nhận không đạt / Rejected goods · " + receipt.Number,
                CreatedAt = Now,
            };
            db.Add(dispute);
            var hold = new SalesHold
            {
                DocumentId = order.Id,
                CaseId = dispute.Id,
                CreatedBy = actor,
                Reason = dispute.Reason,
            };
            order.Holds.Add(hold);
            db.Add(hold);
            order.CompletedAt = null;
            Event(order, actor, "CaseOpened", dispute.Reason);
        }
    }
}
