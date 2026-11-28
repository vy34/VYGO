using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Banking.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Banking.Services;

/// <summary>Admin review of bank transactions that need attention and of failed webhook events.</summary>
public sealed class BankReviewService(VygoDbContext db)
{
    private const int PageSize = 50;

    public async Task<object> QueueAsync(int page, CancellationToken ct) =>
        new
        {
            transactions = await db.Set<BankTransaction>()
                .AsNoTracking()
                .Where(x => x.Status == "ReviewRequired" || x.Status == "Unmatched")
                .OrderByDescending(x => x.CreatedAt)
                .Skip((Math.Clamp(page, 1, 100000) - 1) * PageSize)
                .Take(PageSize)
                .Select(x => new
                {
                    x.Id,
                    x.TransactionId,
                    x.Amount,
                    x.AllocatedAmount,
                    x.Status,
                    x.ReviewReason,
                    x.PaymentRequestId,
                    x.TransactionDate,
                    x.CreatedAt,
                })
                .ToArrayAsync(ct),
            failedEvents = await db.Set<BankWebhookInbox>()
                .AsNoTracking()
                .Where(x => x.Status == "DeadLetter")
                .OrderBy(x => x.ReceivedAt)
                .Take(PageSize)
                .Select(x => new
                {
                    x.Id,
                    x.EventType,
                    x.ErrorCode,
                    x.RetryCount,
                    x.ReceivedAt,
                })
                .ToArrayAsync(ct),
        };

    /// <summary>Puts a dead-lettered webhook event back in the processing queue.</summary>
    public async Task RetryEventAsync(Guid actor, Guid id, CancellationToken ct)
    {
        var inbox =
            await db.Set<BankWebhookInbox>().SingleOrDefaultAsync(x => x.Id == id && x.Status == "DeadLetter", ct)
            ?? throw new TradeException("BANK_EVENT_NOT_FOUND", 404);
        inbox.Status = "Received";
        inbox.RetryCount = 0;
        inbox.NextAttemptAt = DateTimeOffset.UtcNow;
        // Retain the operator's retry in the existing audit store rather than replacing the raw payload.
        db.Add(
            new BankAuditEvent
            {
                ActorId = actor,
                ResourceId = id,
                Action = "BankInboxRetry",
            }
        );
        await db.SaveChangesAsync(ct);
    }

    public async Task<object> TransactionAsync(Guid id, CancellationToken ct)
    {
        var transaction =
            await db.Set<BankTransaction>().AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new TradeException("BANK_TRANSACTION_NOT_FOUND", 404);
        var source = await db.Set<BankWebhookInbox>()
            .AsNoTracking()
            .Where(x => x.Id == transaction.InboxId)
            .Select(x => new
            {
                x.ReceivedAt,
                x.ProcessedAt,
                x.Payload,
            })
            .SingleAsync(ct);
        var allocations = await db.Set<BankPaymentAllocation>()
            .AsNoTracking()
            .Where(x => x.BankTransactionId == id)
            .ToArrayAsync(ct);
        var commissionAllocations = await db.Set<CommissionBankAllocation>()
            .AsNoTracking()
            .Where(x => x.BankTransactionId == id)
            .ToArrayAsync(ct);
        return new
        {
            transaction,
            source,
            allocations,
            commissionAllocations,
        };
    }
}
