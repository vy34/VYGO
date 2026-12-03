using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Controllers;

[ApiController, Authorize(Roles = UserRoles.Admin)]
[Route("api/v1/admin/marketplace"), ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class MarketplaceController(IMarketplaceService marketplace) : ControllerBase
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

    [HttpGet("orders")]
    public Task<IActionResult> Orders(
        [FromQuery] string? search,
        [FromQuery] string? state,
        [FromQuery] int page = 1,
        CancellationToken ct = default,
        [FromQuery] string? number = null,
        [FromQuery] string? seller = null,
        [FromQuery] string? buyer = null
    ) => Run(() => marketplace.OrdersAsync(Actor, search, state, page, ct, new(number, seller, buyer)));

    [HttpGet("revenue")]
    public Task<IActionResult> Revenue(
        [FromQuery] DateTimeOffset from,
        [FromQuery] DateTimeOffset before,
        CancellationToken ct
    ) => Run(() => marketplace.RevenueAsync(Actor, from, before, ct));

    [HttpGet("orders/{id:guid}")]
    public Task<IActionResult> Order(Guid id, CancellationToken ct) => Run(() => marketplace.OrderAsync(Actor, id, ct));

    [HttpPost("orders/{id:guid}/shipment-cancellation-support/reply")]
    public Task<IActionResult> ShipmentCancellationReply(
        Guid id,
        ShipmentCancellationSupportReply request,
        CancellationToken ct
    ) => Run(() => marketplace.RespondToShipmentCancellationAsync(Actor, id, request, ct));

    [HttpGet("sellers/{seller:guid}/commission-policies")]
    public Task<IActionResult> Policies(Guid seller, CancellationToken ct) =>
        Run(() => marketplace.PoliciesAsync(Actor, seller, ct));

    [HttpPost("commission-policies")]
    public Task<IActionResult> Policy(CommissionPolicyRequest r, CancellationToken ct) =>
        Run(() => marketplace.ProposePolicyAsync(Actor, r, ct));

    [HttpGet("orders/{id:guid}/commission")]
    public Task<IActionResult> Commission(Guid id, CancellationToken ct) =>
        Run(() => marketplace.CommissionAsync(Actor, id, ct));

    [HttpPost("orders/{id:guid}/commission-receipts")]
    public Task<IActionResult> Collect(Guid id, CommissionReceiptRequest r, CancellationToken ct) =>
        Run(() => marketplace.CollectCommissionAsync(Actor, id, r, ct));
}
