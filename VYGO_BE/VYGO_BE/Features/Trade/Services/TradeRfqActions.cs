using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class TradeService
{
    public async Task<RfqResponse> ActAsync(Guid owner, Guid id, RfqActionRequest request, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockRfqWorkflow(ct);
        var rfq =
            await Owned(owner).Include(x => x.Seller).Include(x => x.Events).SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new TradeException("RFQ_NOT_FOUND", 404);
        await LockAccount(rfq.BuyerId, ct);
        if (
            request.RequestKey != Guid.Empty
            && await ReplayRfq(owner, request.RequestKey, new { id, request }, ct) is Guid previous
        )
            return await GetAsync(owner, previous, ct);
        Require(request.ExpectedVersion == Convert.ToBase64String(rfq.RowVersion), "REQUEST_CHANGED", 409);
        var buyer = rfq.BuyerId == owner;
        if (request.Action == "ConfirmFulfillment")
            throw new TradeException("USE_ORDER_FULFILLMENT", 410);
        if (request.Action == "Submit")
        {
            Require(rfq.Kind != "Sample", "SAMPLE_WORKFLOW_RETIRED", 410);
            Require(buyer && rfq.Status == "Draft", "RFQ_ACTION_FORBIDDEN", 403);
            rfq.BuyerName = await BuyerCompanyName(owner, ct);
            await ValidateRfqSubmission(rfq, ct);
            await RequireRfqQuota(owner, ct);
            db.Add(
                new MarketplaceNotice
                {
                    UserId = rfq.Seller.OwnerUserId,
                    RfqId = rfq.Id,
                    Title = "RFQ Submit · " + rfq.Number,
                    CreatedAt = Now,
                }
            );
            rfq.Status = "Open";
            rfq.SubmittedAt = Now;
            rfq.UpdatedAt = Now;
            Snapshot(rfq);
            db.RfqEvents.Add(
                new()
                {
                    RfqId = id,
                    ActorId = owner,
                    ActorRole = "Buyer",
                    Action = "Submit",
                    Message = request.Message.Trim(),
                    CreatedAt = Now,
                }
            );
            Event(owner, "RfqSubmitted");
            RememberRfq(owner, request.RequestKey, new { id, request }, id);
            await Save(ct);
            await tx.CommitAsync(ct);
            return await GetAsync(owner, id, ct);
        }
        Require(
            request.Action == "Message"
                || (buyer ? request.Action is "Cancel" or "Close" : request.Action is "Respond" or "Decline"),
            "RFQ_ACTION_FORBIDDEN",
            403
        );
        Require(rfq.Status is "Draft" or "Open" or "Submitted" or "Responded", "RFQ_CLOSED", 409);
        Require(rfq.Status != "Draft" || buyer && request.Action == "Cancel", "RFQ_STATE_INVALID", 409);
        Require(buyer || rfq.Seller.Status != SellerProfileStatus.Suspended, "SELLER_SUSPENDED", 409);
        Require(request.Action != "Close" || rfq.Status is "Open" or "Responded", "RFQ_STATE_INVALID", 409);
        Require(request.Message.Trim().Length is >= 3 and <= 3000 && rfq.Events.Count < 100, "RFQ_MESSAGE_INVALID");
        if (rfq.Status != "Draft")
            db.Add(
                new MarketplaceNotice
                {
                    UserId = buyer ? rfq.Seller.OwnerUserId : rfq.BuyerId,
                    RfqId = rfq.Id,
                    Title = "RFQ " + request.Action + " · " + rfq.Number,
                    CreatedAt = Now,
                }
            );
        rfq.Status = request.Action switch
        {
            "Message" => rfq.Status,
            "Respond" => rfq.Status == "Open" ? "Open" : "Responded",
            "Decline" => "Declined",
            "Cancel" => "Cancelled",
            _ => "Closed",
        };
        rfq.UpdatedAt = Now;
        db.RfqEvents.Add(
            new()
            {
                Rfq = rfq,
                ActorId = owner,
                ActorRole = buyer ? "Buyer" : "Seller",
                Action = request.Action,
                Message = request.Message.Trim(),
                CreatedAt = Now,
            }
        );
        RememberRfq(owner, request.RequestKey, new { id, request }, id);
        await Save(ct);
        await tx.CommitAsync(ct);
        return await GetAsync(owner, id, ct);
    }
}
