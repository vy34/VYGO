using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Services;

namespace VYGO.Api.Features.Trade.Controllers;

[ApiController, Authorize(Roles = UserRoles.Seller + "," + UserRoles.Admin)]
[Route("api/v1/marketplace/commission-collection/sellers/{seller:guid}")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class CommissionCollectionController(CommissionCollectionService service) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirst("sub")!.Value);

    private async Task<IActionResult> Run(Func<Task<CommissionCollectionResponse>> task)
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

    [HttpGet]
    public Task<IActionResult> Get(Guid seller, CancellationToken ct) => Run(() => service.GetAsync(Actor, seller, ct));

    [HttpPut("restriction"), Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Set(Guid seller, SellerOrderRestrictionRequest request, CancellationToken ct) =>
        Run(() => service.SetBlockedAsync(Actor, seller, request, ct));
}
