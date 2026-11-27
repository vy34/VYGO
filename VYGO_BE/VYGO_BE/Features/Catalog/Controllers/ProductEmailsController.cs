using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Services;

namespace VYGO.Api.Features.Catalog.Controllers;

[ApiController, Route("api/v1/product-emails")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class ProductEmailsController(ProductDigestService service, ProductEmailRecipientService recipients)
    : ControllerBase
{
    private Guid Buyer => Guid.Parse(User.FindFirst("sub")!.Value);

    [HttpGet, Authorize(Roles = UserRoles.Buyer)]
    public async Task<IActionResult> Settings(CancellationToken ct) => Ok(await service.SettingsAsync(Buyer, ct));

    [HttpPut, Authorize(Roles = UserRoles.Buyer)]
    public async Task<IActionResult> Save(SaveProductEmailSettings request, CancellationToken ct)
    {
        if (request.Locale is not ("vi" or "en"))
            return BadRequest(new { errorCode = "LOCALE_INVALID" });
        return Ok(await service.SaveSettingsAsync(Buyer, request, ct));
    }

    [HttpGet("history"), Authorize(Roles = UserRoles.Buyer)]
    public async Task<IActionResult> History(CancellationToken ct) => Ok(await service.HistoryAsync(Buyer, ct));

    private async Task<IActionResult> ChangeRecipient(Func<Task<ProductEmailSettings>> action)
    {
        try
        {
            return Ok(await action());
        }
        catch (ProductEmailRecipientException e)
        {
            return StatusCode(e.Status, new { errorCode = e.Code });
        }
    }

    [HttpPost("recipient"), Authorize(Roles = UserRoles.Buyer)]
    public Task<IActionResult> RequestRecipient(ChangeProductEmailRecipient request, CancellationToken ct) =>
        ChangeRecipient(() => recipients.RequestAsync(Buyer, request, ct));

    [HttpPost("recipient/confirm"), Authorize(Roles = UserRoles.Buyer)]
    public Task<IActionResult> ConfirmRecipient(ConfirmProductEmailRecipient request, CancellationToken ct) =>
        ChangeRecipient(() => recipients.ConfirmAsync(Buyer, request.Code, ct));

    [HttpDelete("recipient"), Authorize(Roles = UserRoles.Buyer)]
    public Task<IActionResult> CancelRecipient(CancellationToken ct) =>
        ChangeRecipient(() => recipients.CancelAsync(Buyer, ct));

    // GET only shows a confirmation: mail security scanners must not unsubscribe recipients.
    [HttpGet("unsubscribe/{token}"), AllowAnonymous]
    public IActionResult Confirmation(string token)
    {
        if (!ValidToken(token))
            return NotFound();
        SecurePage();
        return Content(
            "<!doctype html><html lang=\"vi\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\"><title>VYGO — Email</title>"
                + "<h1>VYGO</h1><p>Hủy đăng ký email giới thiệu nông sản mới? / Unsubscribe from new product emails?</p>"
                + "<form method=\"post\"><button type=\"submit\">Hủy đăng ký / Unsubscribe</button></form></html>",
            "text/html; charset=utf-8"
        );
    }

    [HttpPost("unsubscribe/{token}"), AllowAnonymous]
    public async Task<IActionResult> Unsubscribe(string token, CancellationToken ct)
    {
        if (!ValidToken(token))
            return NotFound();
        SecurePage();
        // The unguessable token authorizes only revoking this subscription, without a login cookie.
        if (!await service.UnsubscribeAsync(token, ct))
            return NotFound();
        return Content(
            "<!doctype html><html lang=\"vi\"><meta charset=\"utf-8\"><title>VYGO — Email</title><h1>VYGO</h1><p>Đã hủy đăng ký. / You have been unsubscribed.</p></html>",
            "text/html; charset=utf-8"
        );
    }

    private static bool ValidToken(string token) => token.Length == 64 && token.All(char.IsAsciiHexDigit);

    private void SecurePage()
    {
        Response.Headers.ContentSecurityPolicy =
            "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
        Response.Headers["Referrer-Policy"] = "no-referrer";
        Response.Headers.XContentTypeOptions = "nosniff";
    }
}
