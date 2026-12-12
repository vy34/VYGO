using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Controllers;

[ApiController, Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller)]
[Route("api/v1/sales"), ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class SalesController(ISalesService sales) : ControllerBase
{
    private static bool Retired(string kind) => kind is "Invoice" or "Credit";

    private static SalesDocumentResponse ActiveActions(SalesDocumentResponse d) =>
        d with
        {
            AllowedActions = Retired(d.Kind)
                ? []
                : d.AllowedActions.Where(a => a is not ("Create:Invoice" or "Create:Credit" or "Allocate")).ToArray(),
        };

    private async Task<SalesDocumentResponse> SaveActive(Guid? id, SaveSalesRequest request, CancellationToken ct)
    {
        if (Retired(request.Kind) || request.Allocations.Length > 0)
            throw new TradeException("INVOICE_WORKFLOW_RETIRED", 410);
        if (request.SourceId is Guid source && Retired((await sales.GetAsync(Actor, source, ct)).Kind))
            throw new TradeException("INVOICE_WORKFLOW_RETIRED", 410);
        if (id is Guid document && Retired((await sales.GetAsync(Actor, document, ct)).Kind))
            throw new TradeException("INVOICE_WORKFLOW_RETIRED", 410);
        return await sales.SaveAsync(Actor, id, request, ct);
    }

    private async Task<SalesDocumentResponse> ActActive(Guid id, SalesActionRequest request, CancellationToken ct)
    {
        if (Retired((await sales.GetAsync(Actor, id, ct)).Kind) && request.Action != "Cancel")
            throw new TradeException("INVOICE_WORKFLOW_RETIRED", 410);
        return await sales.ActAsync(Actor, id, request, ct);
    }

    private Guid Actor => Guid.Parse(User.FindFirst("sub")!.Value);

    private async Task<IActionResult> Run<T>(Func<Task<T>> task)
    {
        try
        {
            object? result = await task();
            return Ok(
                result switch
                {
                    SalesDocumentResponse d => ActiveActions(d),
                    SalesPage p => p with { Items = p.Items.Select(ActiveActions).ToArray() },
                    SalesFlowResponse f => f with
                    {
                        Documents = f.Documents.Where(d => !Retired(d.Kind)).Select(ActiveActions).ToArray(),
                    },
                    _ => result,
                }
            );
        }
        catch (TradeException e)
        {
            return Error(e.Code, e.Status);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Error("REQUEST_CHANGED", 409);
        }
        catch (DbUpdateException e) when (SqlNumber(e) is 2601 or 2627 or 1205)
        {
            return Error("REQUEST_CHANGED", 409);
        }
        catch (Microsoft.Data.SqlClient.SqlException e) when (e.Number is 1205 or 51001)
        {
            return Error("REQUEST_CHANGED", 409);
        }
    }

    private static int? SqlNumber(Exception e)
    {
        for (Exception? c = e; c != null; c = c.InnerException)
            if (c is Microsoft.Data.SqlClient.SqlException s)
                return s.Number;
        return null;
    }

    private ObjectResult Error(string code, int status) =>
        StatusCode(
            status,
            new ProblemDetails
            {
                Title = code,
                Status = status,
                Extensions = { ["errorCode"] = code, ["traceId"] = HttpContext.TraceIdentifier },
            }
        );

    [HttpGet("documents")]
    public Task<IActionResult> List(
        [FromQuery] string? kind,
        [FromQuery] string? state,
        [FromQuery] string? search,
        [FromQuery] int page = 1,
        CancellationToken ct = default,
        [FromQuery] Guid? rfqId = null,
        [FromQuery] DateTimeOffset? validUntilFrom = null,
        [FromQuery] DateTimeOffset? validUntilBefore = null,
        [FromQuery] bool effectiveOnly = false,
        [FromQuery] string? number = null,
        [FromQuery] string? partner = null,
        [FromQuery] string? destination = null,
        [FromQuery] string? work = null,
        [FromQuery] string? purchaseItem = null,
        [FromQuery] string? purchaseUnit = null,
        [FromQuery] string? purchaseCurrency = null,
        [FromQuery] int purchaseMonths = 0
    ) =>
        Retired(kind ?? "")
            ? Task.FromResult<IActionResult>(Error("INVOICE_WORKFLOW_RETIRED", 410))
            : Run(() =>
                sales.ListAsync(
                    Actor,
                    kind,
                    state,
                    search,
                    page,
                    ct,
                    rfqId,
                    validUntilFrom,
                    validUntilBefore,
                    effectiveOnly,
                    new(number, partner, destination, purchaseItem, purchaseUnit, purchaseCurrency, purchaseMonths),
                    work
                )
            );

    [HttpGet("documents/register")]
    public Task<IActionResult> Register(
        [FromQuery] string kind = "Order",
        [FromQuery] string? state = null,
        [FromQuery] string? search = null,
        [FromQuery] int page = 1,
        CancellationToken ct = default,
        [FromQuery] DateTimeOffset? validUntilFrom = null,
        [FromQuery] DateTimeOffset? validUntilBefore = null,
        [FromQuery] string? number = null,
        [FromQuery] string? partner = null,
        [FromQuery] string? destination = null,
        [FromQuery] string? work = null,
        [FromQuery] string? purchaseItem = null,
        [FromQuery] string? purchaseUnit = null,
        [FromQuery] string? purchaseCurrency = null,
        [FromQuery] int purchaseMonths = 0
    ) =>
        Run(() =>
            sales.RegisterAsync(
                Actor,
                kind,
                state,
                search,
                page,
                ct,
                validUntilFrom,
                validUntilBefore,
                new(number, partner, destination, purchaseItem, purchaseUnit, purchaseCurrency, purchaseMonths),
                work
            )
        );

    [HttpGet("payment-attention")]
    public Task<IActionResult> PaymentAttention([FromQuery] string workspace, CancellationToken ct) =>
        Run(() => sales.PaymentAttentionAsync(Actor, workspace, ct));

    [HttpGet("work-attention")]
    public Task<IActionResult> WorkAttention([FromQuery] string workspace, CancellationToken ct) =>
        Run(() => sales.WorkAttentionAsync(Actor, workspace, ct));

    [HttpGet("buyer-order-activity")]
    public Task<IActionResult> BuyerOrderActivity([FromQuery] int months = 6, CancellationToken ct = default) =>
        Run(() => sales.BuyerOrderActivityAsync(Actor, months, ct));

    [HttpGet("seller-order-activity")]
    public Task<IActionResult> SellerOrderActivity([FromQuery] int months = 6, CancellationToken ct = default) =>
        Run(() => sales.SellerOrderActivityAsync(Actor, months, ct));

    [HttpGet("seller-performance")]
    public Task<IActionResult> SellerPerformance([FromQuery] int months = 12, CancellationToken ct = default) =>
        Run(() => sales.SellerPerformanceAsync(Actor, months, ct));

    [HttpGet("buyer-performance")]
    public Task<IActionResult> BuyerPerformance([FromQuery] int months = 12, CancellationToken ct = default) =>
        Run(() => sales.BuyerPerformanceAsync(Actor, months, ct));

    [HttpGet("documents/{id:guid}")]
    public Task<IActionResult> Get(Guid id, CancellationToken ct) => Run(() => sales.GetAsync(Actor, id, ct));

    [HttpGet("documents/{id:guid}/history")]
    public Task<IActionResult> History(Guid id, CancellationToken ct) => Run(() => sales.HistoryAsync(Actor, id, ct));

    [HttpPost("documents"), RequestSizeLimit(250_000)]
    public Task<IActionResult> Create(SaveSalesRequest r, CancellationToken ct) => Run(() => SaveActive(null, r, ct));

    [HttpPost("quotation-number")]
    public Task<IActionResult> ReserveNumber(ReserveQuotationNumberRequest r, CancellationToken ct) =>
        Run(() => sales.ReserveQuotationNumberAsync(Actor, r, ct));

    [HttpPost("contract-number")]
    public Task<IActionResult> ReserveContractNumber(ReserveContractNumberRequest r, CancellationToken ct) =>
        Run(() => sales.ReserveContractNumberAsync(Actor, r, ct));

    [HttpPut("documents/{id:guid}"), RequestSizeLimit(250_000)]
    public Task<IActionResult> Save(Guid id, SaveSalesRequest r, CancellationToken ct) =>
        Run(() => SaveActive(id, r, ct));

    [HttpPost("documents/{id:guid}/actions")]
    public Task<IActionResult> Act(Guid id, SalesActionRequest r, CancellationToken ct) =>
        Run(() => ActActive(id, r, ct));

    [HttpGet("documents/{id:guid}/flow")]
    public Task<IActionResult> Flow(Guid id, CancellationToken ct) => Run(() => sales.FlowAsync(Actor, id, ct));

    [HttpPost("documents/{id:guid}/allocations")]
    public Task<IActionResult> Allocate(Guid id, AllocateSalesRequest r, CancellationToken ct) =>
        Task.FromResult<IActionResult>(Error("INVOICE_WORKFLOW_RETIRED", 410));

    [HttpPost("documents/{id:guid}/cases")]
    public Task<IActionResult> Case(Guid id, SalesCaseRequest r, CancellationToken ct) =>
        Run(() => sales.CaseAsync(Actor, id, r, ct));

    [HttpPost("documents/{id:guid}/payment-schedule"), RequestSizeLimit(50_000)]
    public Task<IActionResult> PaymentSchedule(Guid id, PaymentScheduleCommand r, CancellationToken ct) =>
        Run(() => sales.PaymentScheduleAsync(Actor, id, r, ct));

    [HttpPost("documents/{id:guid}/order-change"), RequestSizeLimit(50_000)]
    public Task<IActionResult> OrderChange(Guid id, OrderChangeCommand r, CancellationToken ct) =>
        Run(() => sales.OrderChangeAsync(Actor, id, r, ct));

    [HttpGet("documents/{id:guid}/settlement-options")]
    public Task<IActionResult> SettlementOptions(Guid id, [FromQuery] string target, CancellationToken ct) =>
        target is "Credit" or "Allocate"
            ? Task.FromResult<IActionResult>(Error("INVOICE_WORKFLOW_RETIRED", 410))
            : Run(() => sales.SettlementOptionsAsync(Actor, id, target, ct));

    [HttpGet("documents/{id:guid}/source-lines")]
    public Task<IActionResult> SourceLines(Guid id, [FromQuery] string target, CancellationToken ct) =>
        Retired(target)
            ? Task.FromResult<IActionResult>(Error("INVOICE_WORKFLOW_RETIRED", 410))
            : Run(() => sales.SourceLinesAsync(Actor, id, target, ct));

    [HttpGet("documents/{id:guid}/compatible-quotes")]
    public Task<IActionResult> CompatibleQuotes(Guid id, CancellationToken ct) =>
        Run(() => sales.CompatibleQuotesAsync(Actor, id, ct));

    [HttpGet("team")]
    public Task<IActionResult> Team(CancellationToken ct) => Run(() => sales.TeamAsync(Actor, ct));

    [HttpPost("team")]
    public Task<IActionResult> Invite(SalesTeamRequest r, CancellationToken ct) =>
        Run(() => sales.InviteAsync(Actor, r, ct));

    [HttpPost("team/{organization:guid}/join")]
    public Task<IActionResult> Join(Guid organization, CancellationToken ct) =>
        Run(() => sales.JoinAsync(Actor, organization, ct));

    [HttpPost("team/{user:guid}/revoke")]
    public Task<IActionResult> Revoke(Guid user, CancellationToken ct) => Run(() => sales.RevokeAsync(Actor, user, ct));

    [HttpPost("documents/{id:guid}/files"), Consumes("multipart/form-data"), RequestSizeLimit(5_100_000)]
    public async Task<IActionResult> Upload(
        Guid id,
        IFormFile file,
        [FromForm] bool shared,
        CancellationToken ct,
        [FromForm] Guid? requestKey = null
    )
    {
        if (file.Length > 5_000_000)
            return Error("FILE_INVALID", 400);
        using var stream = new MemoryStream();
        await file.CopyToAsync(stream, ct);
        return await Run(() =>
            sales.UploadAsync(Actor, id, file.FileName, file.ContentType, shared, stream.ToArray(), ct, requestKey)
        );
    }

    [HttpDelete("documents/{id:guid}/files/{file:guid}")]
    public Task<IActionResult> DeleteFile(Guid id, Guid file, CancellationToken ct) =>
        Run(() => sales.DeleteFileAsync(Actor, id, file, ct));

    [HttpGet("documents/{id:guid}/files/{file:guid}")]
    public async Task<IActionResult> Download(Guid id, Guid file, CancellationToken ct)
    {
        try
        {
            var f = await sales.FileAsync(Actor, id, file, ct);
            return File(f.Content, f.Type, f.Name);
        }
        catch (TradeException e)
        {
            return Error(e.Code, e.Status);
        }
    }
}
