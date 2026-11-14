using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Application.Trade;
using VYGO.Domain.Identity;

namespace VYGO.Api.Controllers;

[ApiController, Authorize(Roles = UserRoles.Admin)]
[Route("api/v1/admin/marketplace"), ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class MarketplaceController(IMarketplaceService marketplace) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirst("sub")!.Value);
    private async Task<IActionResult> Run<T>(Func<Task<T>> task)
    {
        try { return Ok(await task()); }
        catch (TradeException e) { return StatusCode(e.Status, new ProblemDetails { Title = e.Code, Status = e.Status, Extensions = { ["errorCode"] = e.Code } }); }
        catch (Microsoft.EntityFrameworkCore.DbUpdateException) { return Conflict(new { errorCode = "REQUEST_CHANGED" }); }
    }
    [HttpGet("orders")]
    public Task<IActionResult> Orders([FromQuery] string? search, [FromQuery] string? state, [FromQuery] int page = 1, CancellationToken ct = default) => Run(() => marketplace.OrdersAsync(Actor, search, state, page, ct));
    [HttpGet("orders/{id:guid}")]
    public Task<IActionResult> Order(Guid id, CancellationToken ct) => Run(() => marketplace.OrderAsync(Actor, id, ct));
    [HttpGet("sellers/{seller:guid}/commission-policies")]
    public Task<IActionResult> Policies(Guid seller, CancellationToken ct) => Run(() => marketplace.PoliciesAsync(Actor, seller, ct));
    [HttpPost("commission-policies")]
    public Task<IActionResult> Policy(CommissionPolicyRequest r, CancellationToken ct) => Run(() => marketplace.ProposePolicyAsync(Actor, r, ct));
    [HttpGet("orders/{id:guid}/commission")]
    public Task<IActionResult> Commission(Guid id, CancellationToken ct) => Run(() => marketplace.CommissionAsync(Actor, id, ct));
    [HttpPost("orders/{id:guid}/commission-receipts")]
    public Task<IActionResult> Collect(Guid id, CommissionReceiptRequest r, CancellationToken ct) => Run(() => marketplace.CollectCommissionAsync(Actor, id, r, ct));
}
