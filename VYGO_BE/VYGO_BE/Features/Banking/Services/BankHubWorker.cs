using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Banking.Contracts;
using VYGO.Api.Features.Banking.Models;
using VYGO.Api.Features.Banking.Realtime;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Banking.Services;

public sealed class BankHubWorker(
    IServiceScopeFactory scopes,
    IConfiguration config,
    SePayWebhookSettings webhooks,
    IHubContext<BankPaymentsHub> hub,
    ILogger<BankHubWorker> logger
) : BackgroundService
{
    private readonly Dictionary<Guid, DateTimeOffset> recoveryRetryAfter = [];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var bankHubEnabled = config.GetValue<bool>("BankHub:Enabled");
        if (!bankHubEnabled && !webhooks.Enabled)
            return;
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                for (var i = 0; i < 100; i++)
                {
                    using var scope = scopes.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
                    var item = await db.Set<BankWebhookInbox>().AsNoTracking()
                        .Where(x =>
                            (bankHubEnabled && x.EventType == "Ipn" || webhooks.Enabled && x.EventType == SePayWebhookSettings.InboxEvent)
                            && x.Status == "Received" && x.NextAttemptAt <= DateTimeOffset.UtcNow
                        )
                        .OrderBy(x => x.ReceivedAt)
                        .FirstOrDefaultAsync(stoppingToken);
                    if (item == null)
                        break;
                    try
                    {
                        BankCredit? credit = null;
                        if (item.EventType == SePayWebhookSettings.InboxEvent)
                        {
                            var delivery = JsonSerializer.Deserialize<SePayWebhookDelivery>(item.Payload)!;
                            credit = await scope.ServiceProvider.GetRequiredService<SePayWebhookClient>()
                                .VerifyAsync(delivery.SellerId, delivery.Payload, stoppingToken);
                        }
                        await scope
                            .ServiceProvider.GetRequiredService<SalesService>()
                            .ProcessBankInboxAsync(stoppingToken, item.Id, credit);
                    }
                    catch (Exception e)
                        when (e is not OperationCanceledException || !stoppingToken.IsCancellationRequested)
                    {
                        await RecordFailure(item.Id, stoppingToken);
                    }
                }
                await Publish(stoppingToken);
                if (bankHubEnabled)
                {
                    await BankEvents(stoppingToken);
                    await Recover(stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception e)
            {
                // No payload, account number, token, or provider response is logged.
                logger.LogWarning(
                    "Bank Hub background cycle failed ({ErrorType}); durable work will retry.",
                    e.GetType().Name
                );
            }
            await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken);
        }
    }

    private async Task RecordFailure(Guid id, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        try
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await BankAccountService.Lock(db, ct);
            var item = await db.Set<BankWebhookInbox>()
                .SingleOrDefaultAsync(x => x.Id == id && x.Status == "Received", ct);
            if (item != null)
            {
                item.RetryCount++;
                item.ErrorCode = "BANK_PROCESSING_FAILED";
                item.NextAttemptAt = DateTimeOffset.UtcNow.AddSeconds(Math.Min(3600, Math.Pow(2, item.RetryCount) * 3));
                if (item.RetryCount >= 8)
                    item.Status = "DeadLetter";
                await db.SaveChangesAsync(ct);
            }
            await tx.CommitAsync(ct);
        }
        catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            logger.LogWarning("Bank Hub retry bookkeeping unavailable ({ErrorType}).", e.GetType().Name);
        }
    }

    private async Task BankEvents(CancellationToken ct)
    {
        using var listing = scopes.CreateScope();
        var pending = await listing
            .ServiceProvider.GetRequiredService<VygoDbContext>()
            .Set<BankWebhookInbox>()
            .Where(x =>
                x.EventType == "BankEvent" && x.Status == "Received" && x.NextAttemptAt <= DateTimeOffset.UtcNow
            )
            .OrderBy(x => x.ReceivedAt)
            .Select(x => x.Id)
            .Take(20)
            .ToArrayAsync(ct);
        foreach (var id in pending)
        {
            using var scope = scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            try
            {
                var item = await db.Set<BankWebhookInbox>().SingleAsync(x => x.Id == id, ct);
                if (item.Status != "Received")
                    continue;
                using var json = JsonDocument.Parse(item.Payload);
                var meta = json.RootElement.GetProperty("metadata");
                var link = BankHubPayload.Text(meta, "link_token_xid");
                var xid = BankHubPayload.Text(meta, "bank_account_xid");
                var seller =
                    await db.Set<BankLinkSession>()
                        .Where(x => x.ProviderReference == link)
                        .Select(x => (Guid?)x.SellerId)
                        .FirstOrDefaultAsync(ct)
                    ?? await db.Set<SellerBankAccount>()
                        .Where(x => x.BankAccountXid == xid)
                        .Select(x => (Guid?)x.SellerId)
                        .FirstOrDefaultAsync(ct);
                if (seller != null)
                    await scope.ServiceProvider.GetRequiredService<BankAccountService>().SyncAsync(seller.Value, ct);
                // Webhook metadata is only a hint; account activation always comes from authenticated REST.
                item.Status = seller == null ? "Rejected" : "Processed";
                item.ProcessedAt = DateTimeOffset.UtcNow;
                await db.SaveChangesAsync(ct);
            }
            catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                await RecordFailure(id, ct);
            }
        }
    }

    private async Task Publish(CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var items = await db.Set<BankOutboxMessage>()
            .Where(x => x.PublishedAt == null)
            .OrderBy(x => x.CreatedAt)
            .Take(100)
            .ToArrayAsync(ct);
        foreach (var item in items)
        {
            var recipients =
                item.Purpose == "Commission"
                    ? (
                        await (
                            from grant in db.UserRoles
                            join role in db.Roles on grant.RoleId equals role.Id
                            where role.Name == "Admin"
                            select grant.UserId.ToString()
                        ).ToArrayAsync(ct)
                    )
                        .Append(item.SellerId.ToString())
                        .Distinct()
                        .ToArray()
                    : new[] { item.BuyerId.ToString(), item.SellerId.ToString() };
            await hub
                .Clients.Users(recipients)
                .SendAsync(
                    "PaymentStatusChanged",
                    new
                    {
                        eventId = item.Id,
                        orderId = item.OrderId,
                        paymentRequestId = item.PaymentRequestId,
                    },
                    ct
                );
            await hub
                .Clients.Users(recipients)
                .SendAsync("NotificationCreated", new { eventId = item.Id, orderId = item.OrderId }, ct);
            item.PublishedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync(ct);
        }
    }

    private async Task Recover(CancellationToken ct)
    {
        using var listing = scopes.CreateScope();
        var due = DateTimeOffset.UtcNow.AddMinutes(-5);
        var coolingDown = recoveryRetryAfter.Where(x => x.Value > DateTimeOffset.UtcNow).Select(x => x.Key).ToArray();
        var webhookSellers = webhooks.SellerIds;
        var sellers = await listing
            .ServiceProvider.GetRequiredService<VygoDbContext>()
            .Set<BankCompany>()
            .Where(x =>
                (x.TransactionsThrough == null || x.TransactionsThrough < due) && !coolingDown.Contains(x.SellerId)
                && !webhookSellers.Contains(x.SellerId)
                && !x.CompanyXid.StartsWith(SePayWebhookSettings.AccountPrefix)
            )
            .OrderBy(x => x.TransactionsThrough)
            .Select(x => x.SellerId)
            .Take(10)
            .ToArrayAsync(ct);
        foreach (var seller in sellers)
        {
            using var scope = scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            try
            {
                var company = await db.Set<BankCompany>().SingleAsync(x => x.SellerId == seller, ct);
                await scope.ServiceProvider.GetRequiredService<BankAccountService>().SyncAsync(company.SellerId, ct);
                var through = DateTimeOffset.UtcNow;
                // Durable watermark plus a one-day overlap, paginated until complete. No fixed lookback gap after downtime.
                var earliestRequest = await (
                    from request in db.Set<BankPaymentRequest>()
                    join account in db.Set<SellerBankAccount>() on request.BankAccountId equals account.Id
                    where account.SellerId == seller
                    select (DateTimeOffset?)request.CreatedAt
                ).MinAsync(ct);
                var from = company.TransactionsThrough?.AddDays(-1) ?? earliestRequest ?? through.AddDays(-7);
                var items = await scope
                    .ServiceProvider.GetRequiredService<IBankHubClient>()
                    .TransactionsAsync(company.CompanyXid, from, through, ct);
                foreach (var item in items)
                {
                    if (BankHubPayload.Text(item, "company_xid") != company.CompanyXid)
                        throw new InvalidOperationException("Bank company mismatch");
                    await scope.ServiceProvider.GetRequiredService<BankWebhookService>().EnqueueAsync(item, false, ct);
                }
                company.TransactionsThrough = through;
                await db.SaveChangesAsync(ct);
                recoveryRetryAfter.Remove(seller);
            }
            catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                // One broken seller must not starve other companies waiting for their first sync.
                recoveryRetryAfter[seller] = DateTimeOffset.UtcNow.AddMinutes(1);
                logger.LogWarning(
                    "Bank Hub recovery failed for seller {SellerId} ({ErrorType}); watermark retained.",
                    seller,
                    e.GetType().Name
                );
            }
        }
    }
}
