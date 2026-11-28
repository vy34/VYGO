using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Controllers;

[ApiController, Authorize(Roles = UserRoles.Seller + "," + UserRoles.Admin)]
[Route("api/v1/marketplace/commission-payments"), ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class CommissionPaymentsController(IMarketplaceService marketplace) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirst("sub")!.Value);

    private async Task<IActionResult> Run<T>(Func<Task<T>> task)
    {
        try
        {
            return Ok(await task());
        }
        catch (TradeException e)
        {
            return StatusCode(
                e.Status,
                new ProblemDetails
                {
                    Title = e.Code,
                    Status = e.Status,
                    Extensions = { ["errorCode"] = e.Code },
                }
            );
        }
        catch (Microsoft.EntityFrameworkCore.DbUpdateException)
        {
            return Conflict(new { errorCode = "REQUEST_CHANGED" });
        }
    }

    [HttpGet("bank/{currency}")]
    public Task<IActionResult> Bank(string currency, CancellationToken ct) =>
        Run(() => marketplace.CommissionBankAsync(Actor, currency, ct));

    [HttpPut("bank/{currency}"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> SaveBank(string currency, CommissionBankRequest r, CancellationToken ct) =>
        Run(() => marketplace.SaveCommissionBankAsync(Actor, currency, r, ct));

    [HttpGet]
    public Task<IActionResult> List([FromQuery] Guid? orderId, [FromQuery] Guid? sellerId, CancellationToken ct) =>
        Run(() => marketplace.CommissionPaymentsAsync(Actor, orderId, sellerId, User.IsInRole(UserRoles.Admin), ct));

    [HttpGet("orders")]
    public Task<IActionResult> Orders([FromQuery] CommissionOrderFilter filters, CancellationToken ct) =>
        Run(() => marketplace.CommissionOrdersAsync(Actor, filters, User.IsInRole(UserRoles.Admin), ct));

    [HttpGet("pending"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Pending(CancellationToken ct) =>
        Run(() => marketplace.PendingCommissionPaymentsAsync(Actor, ct));

    [
        HttpPost("orders/{order:guid}"),
        Authorize(Roles = UserRoles.Seller),
        Consumes("multipart/form-data"),
        RequestSizeLimit(50_100_000),
        RequestFormLimits(MultipartBodyLengthLimit = 50_100_000)
    ]
    public async Task<IActionResult> Submit(
        Guid order,
        [FromForm] Guid requestKey,
        [FromForm] decimal amount,
        [FromForm] string? reference,
        [FromForm] string bankVersion,
        [FromForm] List<IFormFile> files,
        CancellationToken ct
    )
    {
        if (files.Count is < 1 or > 10 || files.Any(f => f.Length is <= 4 or > 5_000_000))
            return BadRequest(new { errorCode = "PAYMENT_EVIDENCE_REQUIRED" });
        var proofs = new List<CommissionProofInput>();
        foreach (var file in files)
        {
            using var stream = new MemoryStream();
            await file.CopyToAsync(stream, ct);
            proofs.Add(new(file.FileName, file.ContentType, stream.ToArray()));
        }
        return await Run(() =>
            marketplace.SubmitCommissionPaymentAsync(
                Actor,
                order,
                new(requestKey, amount, reference ?? "", bankVersion, proofs),
                ct
            )
        );
    }

    [HttpPost("{payment:guid}/review"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Review(Guid payment, CommissionPaymentReview r, CancellationToken ct) =>
        Run(() => marketplace.ReviewCommissionPaymentAsync(Actor, payment, r, ct));

    [HttpGet("{payment:guid}/files/{file:guid}")]
    public async Task<IActionResult> File(Guid payment, Guid file, CancellationToken ct)
    {
        try
        {
            var proof = await marketplace.CommissionProofAsync(Actor, payment, file, ct);
            return base.File(proof.Content, proof.Type, proof.Name);
        }
        catch (TradeException e)
        {
            return StatusCode(e.Status, new { errorCode = e.Code });
        }
    }
}
