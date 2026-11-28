using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Controllers;

[ApiController, Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller + "," + UserRoles.Admin)]
[Route("api/v1/marketplace/operations"), ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class MarketplaceOperationsController(IMarketplaceOperations operations) : ControllerBase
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
            return StatusCode(e.Status, new { errorCode = e.Code });
        }
        catch (Microsoft.EntityFrameworkCore.DbUpdateException)
        {
            return Conflict(new { errorCode = "REQUEST_CHANGED" });
        }
    }

    [HttpGet("sellers"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Sellers([FromQuery] string? search, CancellationToken ct) =>
        Run(() => operations.SellersAsync(Actor, search, ct));

    [HttpGet("customer-debts"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> CustomerDebts(CancellationToken ct) =>
        Run(() => operations.CustomerDebtsAsync(Actor, ct));

    [HttpGet("settings/{org:guid}")]
    public Task<IActionResult> Settings(Guid org, CancellationToken ct) =>
        Run(() => operations.SettingsAsync(Actor, org, null, ct));

    [HttpPut("settings/{org:guid}"), Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> Settings(Guid org, MarketplaceSettingsRequest r, CancellationToken ct) =>
        Run(() => operations.SettingsAsync(Actor, org, r.RequireApproval, ct));

    [HttpGet("notices")]
    public Task<IActionResult> Notices(CancellationToken ct) => Run(() => operations.NoticesAsync(Actor, null, ct));

    [HttpPost("notices/{id:guid}/read")]
    public Task<IActionResult> Read(Guid id, CancellationToken ct) => Run(() => operations.NoticesAsync(Actor, id, ct));

    [HttpPost("notices/read-all")]
    public Task<IActionResult> ReadAll(CancellationToken ct) => Run(() => operations.ReadAllNoticesAsync(Actor, ct));

    [HttpDelete("notices/{id:guid}")]
    public Task<IActionResult> DeleteNotice(Guid id, CancellationToken ct) =>
        Run(() => operations.DeleteNoticeAsync(Actor, id, ct));

    [HttpGet("statements/{seller:guid}")]
    public Task<IActionResult> Statements(Guid seller, CancellationToken ct) =>
        Run(() => operations.StatementsAsync(Actor, seller, ct));

    [HttpPost("statements"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Create(FeeStatementRequest r, CancellationToken ct) =>
        Run(() => operations.CreateStatementAsync(Actor, r, ct));

    [HttpPost("statements/{id:guid}/remind"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Remind(Guid id, CancellationToken ct) =>
        Run(() => operations.RemindStatementAsync(Actor, id, ct));
}
