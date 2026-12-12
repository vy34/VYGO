using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Features.Workspace.Services;

namespace VYGO.Api.Features.Workspace.Controllers;

[ApiController]
[Route("api/v1/workspaces")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class WorkspacesController(
    PurchaseRecommendations recommendations,
    SellerCustomerInsightsService customers
) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirst("sub")!.Value);

    [HttpGet("buyer")]
    [Authorize(Roles = UserRoles.Buyer)]
    public IActionResult Buyer() => Ok(new { role = UserRoles.Buyer });

    [HttpGet("seller")]
    [Authorize(Roles = UserRoles.Seller)]
    public IActionResult Seller() => Ok(new { role = UserRoles.Seller });

    [HttpGet("seller/potential-buyers")]
    [Authorize(Roles = UserRoles.Seller)]
    public Task<IReadOnlyList<BuyerRecommendation>> PotentialBuyers(CancellationToken ct) =>
        recommendations.BuyersAsync(Actor, ct);

    [HttpGet("seller/customers")]
    [Authorize(Roles = UserRoles.Seller)]
    public async Task<ActionResult<SellerCustomerInsights>> Customers(
        [FromQuery] int demandMonths = 0,
        CancellationToken ct = default
    )
    {
        if (demandMonths is not (0 or 6 or 12))
            return BadRequest(new { errorCode = "FILTER_INVALID" });

        return await customers.GetAsync(Actor, demandMonths, ct);
    }

    [HttpGet("admin")]
    [Authorize(Roles = UserRoles.Admin)]
    public IActionResult Admin() => Ok(new { role = UserRoles.Admin });
}
