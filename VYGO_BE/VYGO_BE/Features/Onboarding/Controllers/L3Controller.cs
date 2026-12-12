using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Services;

namespace VYGO.Api.Features.Onboarding.Controllers;

[ApiController, Authorize(Roles = "Seller,Admin"), Route("api/v1/verification/l3")]
[EnableRateLimiting("l3")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class L3Controller(L3Service l3) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirst("sub")!.Value);
    private Guid Session => Guid.Parse(User.FindFirst("sid")!.Value);

    private async Task<IActionResult> Run<T>(Func<Task<T>> operation)
    {
        try
        {
            return Ok(await operation());
        }
        catch (OnboardingException ex)
        {
            var problem = new ProblemDetails
            {
                Status = ex.Status,
                Title = ex.Code,
                Extensions = { ["errorCode"] = ex.Code, ["traceId"] = HttpContext.TraceIdentifier },
            };
            if (ex.Field is { } field)
                problem.Extensions["errors"] = new Dictionary<string, string[]>
                {
                    [JsonNamingPolicy.CamelCase.ConvertName(field)] = [ex.Code],
                };
            return StatusCode(ex.Status, problem);
        }
        catch (Microsoft.EntityFrameworkCore.DbUpdateConcurrencyException)
        {
            return Conflict(new { errorCode = "L3_CASE_CHANGED" });
        }
    }

    [HttpGet("orders"), Authorize(Roles = "Seller")]
    public Task<IActionResult> Orders([FromQuery] int page = 1, CancellationToken ct = default) =>
        Run(() => l3.OrdersAsync(Actor, page, ct));

    [HttpGet("eligibility"), Authorize(Roles = "Seller")]
    public Task<IActionResult> Eligibility(CancellationToken ct) => Run(() => l3.EligibilityAsync(Actor, ct));

    [HttpGet("applications")]
    public Task<IActionResult> List(
        [FromQuery] int page = 1,
        [FromQuery] string? state = null,
        CancellationToken ct = default
    ) => Run(() => l3.ListAsync(Actor, User.IsInRole("Admin"), page, state, ct));

    [HttpGet("applications/pending-count"), Authorize(Roles = "Admin")]
    public Task<IActionResult> PendingCount(CancellationToken ct) => Run(() => l3.PendingCountAsync(Actor, ct));

    [HttpGet("applications/{id:guid}")]
    public Task<IActionResult> Detail(Guid id, CancellationToken ct) =>
        Run(() => l3.DetailAsync(Actor, Session, id, ct));

    [HttpPost("applications"), Authorize(Roles = "Seller")]
    public Task<IActionResult> Create(L3Mutation request, CancellationToken ct) =>
        Run(() => l3.ActAsync(Actor, Session, null, "Create", request, ct));

    [HttpPost("applications/{id:guid}/{operation}"), RequestSizeLimit(128_000)]
    public Task<IActionResult> Act(Guid id, string operation, L3Mutation request, CancellationToken ct)
    {
        var action = operation;
        var ownerAction = action is "Save" or "Submit" or "Revise" or "Withdraw";
        if (ownerAction ? !User.IsInRole("Seller") : !User.IsInRole("Admin"))
            return Task.FromResult<IActionResult>(Forbid());
        return Run(() => l3.ActAsync(Actor, Session, id, action, request, ct));
    }

    [
        HttpPost("applications/{id:guid}/evidence"),
        Consumes("multipart/form-data"),
        RequestSizeLimit(16 * 1024 * 1024),
        RequestFormLimits(MultipartBodyLengthLimit = 16 * 1024 * 1024)
    ]
    [EnableRateLimiting("l3-upload")]
    public Task<IActionResult> Upload(Guid id, [FromForm] string kind, IFormFile file, CancellationToken ct) =>
        Run(async () =>
        {
            if (file.Length is <= 4 or > 15 * 1024 * 1024)
                throw new OnboardingException("L3_FILE_INVALID");
            using var buffer = new MemoryStream();
            await file.CopyToAsync(buffer, ct);
            return await l3.UploadAsync(Actor, Session, id, kind, file.FileName, buffer.ToArray(), ct);
        });

    [HttpPost("evidence/{id:guid}/rescan")]
    [EnableRateLimiting("l3-upload")]
    public Task<IActionResult> Rescan(Guid id, CancellationToken ct) =>
        Run(() => l3.RescanAsync(Actor, Session, id, ct));

    [HttpGet("evidence/{id:guid}")]
    public async Task<IActionResult> Evidence(Guid id, CancellationToken ct)
    {
        try
        {
            var file = await l3.FileAsync(Actor, Session, id, ct);
            Response.Headers.XContentTypeOptions = "nosniff";
            Response.Headers.ContentSecurityPolicy = "sandbox; default-src 'none'";
            return File(file.Bytes, file.ContentType, file.Name);
        }
        catch (OnboardingException ex)
        {
            return StatusCode(ex.Status, new { errorCode = ex.Code });
        }
    }
}
