using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Controllers;

[ApiController, Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller)]
[Route("api/v1")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class TradeController(ITradeService trade) : ControllerBase
{
    private Guid Owner => Guid.Parse(User.FindFirst("sub")!.Value);

    private async Task<IActionResult> Run<T>(Func<Task<T>> action)
    {
        try
        {
            return Ok(await action());
        }
        catch (TradeException ex)
        {
            return Problem(ex);
        }
        catch (Exception ex) when (IsConcurrencyFailure(ex))
        {
            return Problem(new TradeException("REQUEST_CHANGED", 409));
        }
    }

    private static bool IsConcurrencyFailure(Exception error)
    {
        for (Exception? current = error; current is not null; current = current.InnerException)
            if (current is Microsoft.Data.SqlClient.SqlException { Number: 1205 or 51001 })
                return true;
        return false;
    }

    private ObjectResult Problem(TradeException ex) =>
        StatusCode(
            ex.Status,
            new ProblemDetails
            {
                Title = ex.Code,
                Status = ex.Status,
                Extensions = { ["errorCode"] = ex.Code, ["traceId"] = HttpContext.TraceIdentifier },
            }
        );

    [HttpGet("membership")]
    public Task<IActionResult> Membership(CancellationToken ct) => Run(() => trade.MembershipAsync(Owner, ct));

    [HttpPost("membership/demo")]
    public Task<IActionResult> Activate(ActivateMemberRequest request, CancellationToken ct) =>
        Run(() => trade.ActivateAsync(Owner, request, ct));

    [HttpGet("matching"), Authorize(Roles = UserRoles.Buyer)]
    public Task<IActionResult> Match(CancellationToken ct, [FromQuery] bool? requireVerifiedL3Scope = null) =>
        Run(() => trade.MatchAsync(Owner, ct, requireVerifiedL3Scope));

    [HttpPost("rfqs"), Authorize(Roles = UserRoles.Buyer), RequestSizeLimit(100_000)]
    public Task<IActionResult> Create(CreateRfqRequest request, CancellationToken ct) =>
        Run(() => trade.CreateAsync(Owner, request, ct));

    [HttpGet("rfqs")]
    public Task<IActionResult> List(
        [FromQuery] int page = 1,
        CancellationToken ct = default,
        [FromQuery] string? kind = null,
        [FromQuery] string? status = null,
        [FromQuery] string? search = null,
        [FromQuery] string? number = null,
        [FromQuery] string? partner = null,
        [FromQuery] string? subject = null,
        [FromQuery] DateTimeOffset? createdFrom = null,
        [FromQuery] DateTimeOffset? createdBefore = null,
        [FromQuery] string? item = null,
        [FromQuery] string? currency = null
    ) =>
        Run(() =>
            trade.ListAsync(
                Owner,
                page,
                ct,
                kind,
                status,
                search,
                new(number, partner, subject, createdFrom, createdBefore, item, currency)
            )
        );

    [HttpPost("rfqs/drafts"), Authorize(Roles = UserRoles.Buyer), RequestSizeLimit(100_000)]
    public Task<IActionResult> Draft(SaveRfqDraftRequest request, CancellationToken ct) =>
        Run(() => trade.SaveDraftAsync(Owner, null, request, ct));

    [HttpPut("rfqs/{id:guid}/draft"), Authorize(Roles = UserRoles.Buyer), RequestSizeLimit(100_000)]
    public Task<IActionResult> Draft(Guid id, SaveRfqDraftRequest request, CancellationToken ct) =>
        Run(() => trade.SaveDraftAsync(Owner, id, request, ct));

    [HttpGet("rfqs/{id:guid}")]
    public Task<IActionResult> Get(Guid id, CancellationToken ct) => Run(() => trade.GetAsync(Owner, id, ct));

    [HttpPost("rfqs/{id:guid}/actions")]
    public Task<IActionResult> Act(Guid id, RfqActionRequest request, CancellationToken ct) =>
        Run(() => trade.ActAsync(Owner, id, request, ct));

    [HttpPost("rfqs/{id:guid}/files"), Consumes("multipart/form-data"), RequestSizeLimit(5_100_000)]
    public async Task<IActionResult> Upload(Guid id, IFormFile file, CancellationToken ct)
    {
        if (file.Length > 5_000_000)
            return Problem(new TradeException("FILE_INVALID"));
        using var stream = new MemoryStream();
        await file.CopyToAsync(stream, ct);
        return await Run(() => trade.UploadRfqAsync(Owner, id, file.FileName, file.ContentType, stream.ToArray(), ct));
    }

    [HttpGet("rfqs/{id:guid}/files/{file:guid}")]
    public async Task<IActionResult> Download(Guid id, Guid file, CancellationToken ct)
    {
        try
        {
            var f = await trade.RfqFileAsync(Owner, id, file, ct);
            return File(f.Content, f.Type, f.Name);
        }
        catch (TradeException e)
        {
            return Problem(e);
        }
    }
}
