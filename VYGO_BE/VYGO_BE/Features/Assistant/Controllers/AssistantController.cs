using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using VYGO.Api.Features.Assistant.Contracts;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Assistant.Controllers;

[ApiController, Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AssistantController(IChatTranslationService translation, IQuotationAssistantService quotations)
    : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirst("sub")!.Value);

    private async Task<IActionResult> Run<T>(Func<Task<T>> action)
    {
        try
        {
            return Ok(await action());
        }
        catch (AssistantException error)
        {
            return Problem(error.Code, error.Status);
        }
        catch (TradeException error)
        {
            return Problem(error.Code, error.Status);
        }
    }

    private ObjectResult Problem(string code, int status)
    {
        if (status == 429)
            Response.Headers.RetryAfter = "30";
        return StatusCode(
            status,
            new ProblemDetails
            {
                Title = code,
                Status = status,
                Extensions = { ["errorCode"] = code, ["traceId"] = HttpContext.TraceIdentifier },
            }
        );
    }

    /// <summary>Reports whether message translation is configured.</summary>
    [HttpGet("api/v1/assistant/status")]
    public AssistantStatusResponse Status() => new(translation.Enabled, quotations.AiEnabled);

    [HttpPost("api/v1/conversations/{id:guid}/messages/{messageId:long}/translation"), EnableRateLimiting("assistant")]
    public Task<IActionResult> Translate(
        Guid id,
        long messageId,
        ChatTranslationRequest request,
        CancellationToken ct
    ) => Run(() => translation.TranslateAsync(Actor, id, messageId, request.Target, ct));

    [HttpPost("api/v1/sales/documents/{id:guid}/events/{eventId:guid}/translation"), EnableRateLimiting("assistant")]
    public Task<IActionResult> TranslateDocumentMessage(
        Guid id,
        Guid eventId,
        ChatTranslationRequest request,
        CancellationToken ct
    ) => Run(() => translation.TranslateDocumentMessageAsync(Actor, id, eventId, request.Target, ct));

    /// <summary>
    /// Drafts a quotation for an RFQ the seller received: price ranges from the seller's own sales history and
    /// reference prices, texts written by the language model. Nothing is saved.
    /// </summary>
    [HttpPost("api/v1/rfqs/{id:guid}/quotation-draft"), EnableRateLimiting("assistant")]
    [Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> DraftQuotation(Guid id, QuotationDraftRequest request, CancellationToken ct) =>
        Run(() => quotations.DraftAsync(Actor, id, request, ct));
}
