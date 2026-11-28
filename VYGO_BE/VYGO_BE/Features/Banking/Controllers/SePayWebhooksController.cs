using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Banking.Services;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Banking.Controllers;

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
