using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Controllers;

[ApiController, Authorize(Roles = UserRoles.Seller)]
[Route("api/v1/marketplace"), ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class SellerCommissionController(IMarketplaceService marketplace) : ControllerBase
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
    }

    [HttpGet("commission-policies")]
    public Task<IActionResult> Policies(CancellationToken ct) => Run(() => marketplace.PoliciesAsync(Actor, Actor, ct));

    [HttpPost("commission-policies/{id:guid}/accept")]
    public Task<IActionResult> Accept(Guid id, CancellationToken ct) =>
        Run(() => marketplace.AcceptPolicyAsync(Actor, id, ct));

    [HttpGet("orders/{id:guid}/commission")]
    public Task<IActionResult> Commission(Guid id, CancellationToken ct) =>
        Run(() => marketplace.CommissionAsync(Actor, id, ct));

    public sealed record AdoptRequest(Guid RequestKey);

    [HttpPost("orders/{id:guid}/commission-policy")]
    public Task<IActionResult> Adopt(Guid id, AdoptRequest r, CancellationToken ct) =>
        Run(() => marketplace.AdoptPolicyAsync(Actor, id, r.RequestKey, ct));
}
