using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Controllers;

[ApiController, Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller)]
[Route("api/v1/conversations"), ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class SupplierChatController(ISupplierChatService chat) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirst("sub")!.Value);

    private async Task<IActionResult> Run<T>(Func<Task<T>> action)
    {
        try
        {
            return Ok(await action());
        }
        catch (TradeException error)
        {
            return StatusCode(
                error.Status,
                new ProblemDetails
                {
                    Title = error.Code,
                    Status = error.Status,
                    Extensions = { ["errorCode"] = error.Code },
                }
            );
        }
    }

    [HttpPost, Authorize(Roles = UserRoles.Buyer)]
    public Task<IActionResult> Start(StartSupplierChatRequest request, CancellationToken ct) =>
        Run(() => chat.StartAsync(Actor, request.SellerId, ct));

    [HttpPost("from-buyer-recommendation/{buyerId:guid}"), Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> StartFromBuyerRecommendation(Guid buyerId, CancellationToken ct) =>
        Run(() => chat.StartFromBuyerRecommendationAsync(Actor, buyerId, ct));

    [HttpPost("from-rfq/{rfqId:guid}"), Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> StartFromRfq(Guid rfqId, CancellationToken ct) =>
        Run(() => chat.StartFromRfqAsync(Actor, rfqId, ct));

    [HttpGet]
    public Task<IActionResult> List(
        [FromQuery] int page = 1,
        CancellationToken ct = default,
        [FromQuery] string? search = null
    ) => Run(() => chat.ListAsync(Actor, page, ct, search));

    [HttpGet("{id:guid}")]
    public Task<IActionResult> Get(Guid id, [FromQuery] long? before = null, CancellationToken ct = default) =>
        Run(() => chat.GetAsync(Actor, id, before, ct));

    [HttpPost("{id:guid}/messages")]
    public Task<IActionResult> Send(Guid id, SupplierChatSendRequest request, CancellationToken ct) =>
        Run(() => chat.SendAsync(Actor, id, request, ct));

    [HttpPost("{id:guid}/receipts")]
    public Task<IActionResult> Acknowledge(Guid id, SupplierChatReceiptRequest request, CancellationToken ct) =>
        Run(() => chat.AcknowledgeAsync(Actor, id, request, ct));
}
