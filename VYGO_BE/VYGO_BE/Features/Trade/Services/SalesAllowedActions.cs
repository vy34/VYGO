using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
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
}
