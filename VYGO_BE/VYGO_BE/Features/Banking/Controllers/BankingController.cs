using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Banking.Services;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Services;

namespace VYGO.Api.Features.Banking.Controllers;

[
    ApiController,
    Authorize,
    Route("api/v1/banking"),
    ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)
]
public sealed class BankingController(BankAccountService banks, BankReviewService review, SalesService sales)
    : ControllerBase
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
        Run(async () => new
        {
            enabled = banks.Enabled || banks.UsesSePayWebhooks(Actor),
            managed = banks.UsesSePayWebhooks(Actor),
            accounts = await banks.ListAsync(Actor, ct),
        });

    [HttpGet("platform/accounts"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> PlatformAccounts(CancellationToken ct) =>
        Run(async () =>
        {
            var owner = await banks.PlatformOwnerAsync(Actor, ct);
            return new
            {
                enabled = banks.Enabled,
                accounts = await banks.PlatformLinkedAsync(ct) ? await banks.ListAsync(owner, ct) : [],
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
            if (!await banks.PlatformLinkedAsync(ct))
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
                await banks.DefaultActiveAccountAsync(owner, ct)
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
            var owner = await banks.LinkedPlatformOwnerAsync(ct);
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
            await banks.SyncOrderAccountAsync(Actor, ct);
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
            // Validate access before any provider call and refresh only this order's seller.
            var order = await sales.GetAsync(Actor, id, ct);
            await banks.SyncOrderAccountAsync(order.OrganizationId, ct);
            return await sales.CreateBankPaymentAsync(Actor, id, request.InstallmentKey, ct);
        });

    [HttpGet("review"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Review([FromQuery] int page = 1, CancellationToken ct = default) =>
        Run(() => review.QueueAsync(page, ct));

    [HttpPost("events/{id:guid}/retry"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Retry(Guid id, CancellationToken ct) =>
        Run(async () =>
        {
            await review.RetryEventAsync(Actor, id, ct);
            return new { success = true };
        });

    [HttpGet("transactions/{id:guid}"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Transaction(Guid id, CancellationToken ct) => Run(() => review.TransactionAsync(id, ct));
}
