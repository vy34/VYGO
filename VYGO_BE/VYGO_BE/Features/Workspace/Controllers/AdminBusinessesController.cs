using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Auth.Security;
using VYGO.Api.Features.Workspace.Contracts;
using VYGO.Api.Features.Workspace.Services;

namespace VYGO.Api.Features.Workspace.Controllers;

[ApiController, Authorize(Roles = UserRoles.Admin)]
[Route("api/v1/admin/businesses")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AdminBusinessesController(AdminBusinessService businesses) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] string? search,
        [FromQuery] string? role,
        [FromQuery] int page = 1,
        CancellationToken ct = default,
        [FromQuery] string? status = null
    )
    {
        if (
            page < 1
            || page > 100000
            || search?.Length > 200
            || (role is not null and not "" and not UserRoles.Buyer and not UserRoles.Seller)
            || status is not null and not "" and not "Active" and not "Suspended"
        )
            return BadRequest();
        return Ok(await businesses.List(search, role, status, page, ct));
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Detail(Guid id, CancellationToken ct) =>
        await businesses.Detail(id, ct) is { } business ? Ok(business) : NotFound();

    [HttpGet("{id:guid}/history")]
    public async Task<IActionResult> History(Guid id, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        if (page < 1 || page > 100000)
            return BadRequest();
        return await businesses.History(id, page, ct) is { } history ? Ok(history) : NotFound();
    }

    [HttpPost("{id:guid}/moderation"), ValidateCsrf]
    public async Task<IActionResult> Moderate(Guid id, ModerateRequest request, CancellationToken ct)
    {
        if (
            request.Action is not "Suspend" and not "Restore"
            || string.IsNullOrWhiteSpace(request.Reason)
            || request.Reason.Trim().Length is < 5 or > 1000
            || string.IsNullOrEmpty(request.ExpectedVersion)
        )
            return BadRequest(new { errorCode = "MODERATION_INVALID" });
        var actor = Guid.Parse(User.FindFirst("sub")!.Value);
        return await businesses.Moderate(actor, id, request, ct) switch
        {
            ModerationOutcome.Protected => StatusCode(403, new { errorCode = "BUSINESS_PROTECTED" }),
            ModerationOutcome.NotFound => NotFound(),
            ModerationOutcome.Changed => Conflict(new { errorCode = "BUSINESS_CHANGED" }),
            _ => await Detail(id, ct),
        };
    }
}
