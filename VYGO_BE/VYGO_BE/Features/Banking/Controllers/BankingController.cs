using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Banking.Models;
using VYGO.Api.Features.Banking.Services;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Banking.Controllers;

[
    ApiController,
    Authorize,
    Route("api/v1/banking"),
    ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)
]
public sealed class BankingController(BankAccountService banks, SalesService sales, VygoDbContext db) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirst("sub")!.Value);

    private async Task<IActionResult> Run<T>(Func<Task<T>> run)
    {
        try
        {
            return Ok(await run());
        }
        catch (TradeException e)
        {
            return StatusCode(
                e.Status,
                new ProblemDetails
                {
                    Status = e.Status,
                    Title = e.Code,
                    Extensions = { ["errorCode"] = e.Code },
                }
            );
        }
        catch (HttpRequestException)
        {
            return StatusCode(503, new { errorCode = "BANK_PROVIDER_UNAVAILABLE" });
        }
        catch (TaskCanceledException) when (!HttpContext.RequestAborted.IsCancellationRequested)
        {
            return StatusCode(503, new { errorCode = "BANK_PROVIDER_UNAVAILABLE" });
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict(new { errorCode = "REQUEST_CHANGED" });
        }
    }

    [HttpGet("accounts"), Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> Accounts(CancellationToken ct) =>
        Run(async () => new { enabled = banks.Enabled, accounts = await banks.ListAsync(Actor, ct) });

    [HttpGet("platform/accounts"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> PlatformAccounts(CancellationToken ct) =>
        Run(async () =>
        {
            var owner = await banks.PlatformOwnerAsync(Actor, ct);
            return new
            {
                enabled = banks.Enabled,
                accounts = await db.Set<BankCompany>().AnyAsync(x => x.IsPlatform, ct)
                    ? await banks.ListAsync(owner, ct)
                    : [],
            };
        });

    [HttpPost("platform/accounts/link"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> PlatformLink(CancellationToken ct) =>
        Run(() => banks.LinkAsync(Actor, null, ct, platform: true));

    [HttpPost("platform/accounts/{id:guid}/unlink"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> PlatformUnlink(Guid id, CancellationToken ct) =>
        Run(() => banks.LinkAsync(Actor, id, ct, platform: true));

    [HttpPost("platform/accounts/sync"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> PlatformSync(CancellationToken ct) =>
        Run(async () =>
        {
            var owner = await banks.PlatformOwnerAsync(Actor, ct);
            if (!await db.Set<BankCompany>().AnyAsync(x => x.IsPlatform, ct))
                return Array.Empty<VYGO.Api.Features.Banking.Contracts.BankAccountResponse>();
            await banks.SyncAsync(owner, ct);
            return await banks.ListAsync(owner, ct);
        });

    [HttpPost("platform/accounts/{id:guid}/default"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> PlatformDefault(Guid id, CancellationToken ct) =>
        Run(async () =>
        {
            var owner = await banks.PlatformOwnerAsync(Actor, ct, requireLinked: true);
            await banks.SetDefaultAsync(owner, id, ct, Actor);
            return await banks.ListAsync(owner, ct);
        });

    public sealed record ConfigureCommissionAccount(string ExpectedVersion);

    [HttpPost("platform/commission-account"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> ConfigureCommission(ConfigureCommissionAccount request, CancellationToken ct) =>
        Run(async () =>
        {
            banks.RequireEnabled();
            var owner = await banks.PlatformOwnerAsync(Actor, ct, requireLinked: true);
            await banks.SyncAsync(owner, ct);
            var account =
                await db.Set<SellerBankAccount>()
                    .SingleOrDefaultAsync(x => x.SellerId == owner && x.IsDefault && x.Status == "Active", ct)
                ?? throw new TradeException("BANK_ACCOUNT_UNAVAILABLE", 409);
            return await sales.SaveCommissionBankAsync(
                Actor,
                "VND",
                new()
                {
                    BankName = account.BankName,
                    AccountNumber = account.AccountNumber,
                    AccountHolder = account.AccountHolder,
                    ExpectedVersion = request.ExpectedVersion,
                },
                ct
            );
        });

    [HttpGet("commission/orders/{id:guid}/payments"), Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> CommissionPayments(Guid id, CancellationToken ct) =>
        Run(() => sales.CommissionBankPaymentsAsync(Actor, id, banks.Enabled, ct));

    [HttpPost("commission/orders/{id:guid}/payments"), Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> CreateCommissionPayment(Guid id, CancellationToken ct) =>
        Run(async () =>
        {
            banks.RequireEnabled();
            await sales.CommissionBankPaymentsAsync(Actor, id, true, ct);
            var owner = await db.Set<BankCompany>()
                .Where(x => x.IsPlatform)
                .Select(x => (Guid?)x.SellerId)
                .SingleOrDefaultAsync(ct);
            if (owner != null)
                await banks.SyncAsync(owner.Value, ct);
            return await sales.CreateCommissionBankPaymentAsync(Actor, id, ct);
        });

    [HttpPost("accounts/link"), Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> Link(CancellationToken ct) => Run(() => banks.LinkAsync(Actor, null, ct));

    [HttpPost("accounts/{id:guid}/unlink"), Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> Unlink(Guid id, CancellationToken ct) => Run(() => banks.LinkAsync(Actor, id, ct));

    [HttpPost("accounts/sync"), Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> Sync(CancellationToken ct) =>
        Run(async () =>
        {
            await banks.SyncAsync(Actor, ct);
            return await banks.ListAsync(Actor, ct);
        });

    [HttpPost("accounts/{id:guid}/default"), Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> Default(Guid id, CancellationToken ct) =>
        Run(async () =>
        {
            await banks.SetDefaultAsync(Actor, id, ct);
            return await banks.ListAsync(Actor, ct);
        });

    [HttpGet("orders/{id:guid}/payments"), Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller)]
    public Task<IActionResult> Payments(Guid id, CancellationToken ct) =>
        Run(() => sales.BankPaymentsAsync(Actor, id, banks.Enabled, ct));

    public sealed record CreatePayment([Required, StringLength(100, MinimumLength = 1)] string InstallmentKey);

    [HttpPost("orders/{id:guid}/payments"), Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller)]
    public Task<IActionResult> Create(Guid id, CreatePayment request, CancellationToken ct) =>
        Run(async () =>
        {
            banks.RequireEnabled();
            // Validate access before any provider call and refresh only this order's seller.
            var order = await sales.GetAsync(Actor, id, ct);
            await banks.SyncAsync(order.OrganizationId, ct);
            return await sales.CreateBankPaymentAsync(Actor, id, request.InstallmentKey, ct);
        });

    [HttpGet("review"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Review([FromQuery] int page = 1, CancellationToken ct = default) =>
        Run(async () =>
            new
            {
                transactions = await db.Set<BankTransaction>()
                    .AsNoTracking()
                    .Where(x => x.Status == "ReviewRequired" || x.Status == "Unmatched")
                    .OrderByDescending(x => x.CreatedAt)
                    .Skip((Math.Clamp(page, 1, 100000) - 1) * 50)
                    .Take(50)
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
                    .Take(50)
                    .Select(x => new
                    {
                        x.Id,
                        x.EventType,
                        x.ErrorCode,
                        x.RetryCount,
                        x.ReceivedAt,
                    })
                    .ToArrayAsync(ct),
            }
        );

    [HttpPost("events/{id:guid}/retry"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Retry(Guid id, CancellationToken ct) =>
        Run(async () =>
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
                    ActorId = Actor,
                    ResourceId = id,
                    Action = "BankInboxRetry",
                }
            );
            await db.SaveChangesAsync(ct);
            return new { success = true };
        });

    [HttpGet("transactions/{id:guid}"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Transaction(Guid id, CancellationToken ct) =>
        Run(async () =>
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
        });
}

[ApiController, AllowAnonymous, Route("api/webhooks/sepay"), RequestSizeLimit(65536)]
public sealed class SePayWebhooksController(BankWebhookService inbox) : ControllerBase
{
    [HttpPost("ipn")]
    public Task<IActionResult> Ipn(JsonElement payload, CancellationToken ct) => Receive(payload, false, ct);

    [HttpPost("bank-events")]
    public Task<IActionResult> Events(JsonElement payload, CancellationToken ct) => Receive(payload, true, ct);

    private async Task<IActionResult> Receive(JsonElement payload, bool bankEvent, CancellationToken ct)
    {
        var header = bankEvent ? Request.Headers["X-Secret-Key"].ToString() : Request.Headers.Authorization.ToString();
        if (!inbox.Authenticate(header, bankEvent))
            return Unauthorized(new { success = false });
        if (payload.ValueKind != JsonValueKind.Object)
            return BadRequest(new { success = false });
        try
        {
            await inbox.EnqueueAsync(payload, bankEvent, ct);
            return Ok(new { success = true });
        }
        catch (TradeException)
        {
            return BadRequest(new { success = false });
        }
    }
}
