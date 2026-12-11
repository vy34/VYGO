using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Auth.Security;

namespace VYGO.Api.Features.Calendar;

[ApiController, Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller + "," + UserRoles.Admin)]
[Route("api/v1/calendar")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class CalendarController(CalendarService service) : ControllerBase
{
    private Guid Owner => Guid.Parse(User.FindFirst("sub")!.Value);

    [HttpGet]
    public Task<IActionResult> List(
        [FromQuery] DateOnly from,
        [FromQuery] DateOnly to,
        [FromQuery] string timeZone,
        [FromQuery] string workspace,
        CancellationToken ct
    ) =>
        RunAsync(async () =>
        {
            var role = workspace switch
            {
                "buyer" => UserRoles.Buyer,
                "seller" => UserRoles.Seller,
                "admin" => UserRoles.Admin,
                _ => null,
            };
            if (role == null)
                return BadRequest(new { errorCode = "FILTER_INVALID" });
            if (!User.IsInRole(role))
                return Forbid();
            return Ok(await service.ListAsync(Owner, workspace, from, to, timeZone, ct));
        });

    [HttpPost("personal"), ValidateCsrf]
    public Task<IActionResult> Create(SaveCalendarEvent request, CancellationToken ct) =>
        RunAsync(async () => StatusCode(201, await service.SaveAsync(Owner, null, request, ct)));

    [HttpPut("personal/{id:guid}"), ValidateCsrf]
    public Task<IActionResult> Update(Guid id, SaveCalendarEvent request, CancellationToken ct) =>
        RunAsync(async () => Ok(await service.SaveAsync(Owner, id, request, ct)));

    [HttpPut("personal/{id:guid}/completion"), ValidateCsrf]
    public Task<IActionResult> SetCompletion(Guid id, SetCalendarCompletion request, CancellationToken ct) =>
        RunAsync(async () =>
        {
            await service.SetCompletionAsync(Owner, id, request, ct);
            return NoContent();
        });

    [HttpDelete("personal/{id:guid}"), ValidateCsrf]
    public Task<IActionResult> Delete(Guid id, [FromQuery] Guid version, CancellationToken ct) =>
        RunAsync(async () =>
        {
            await service.DeleteAsync(Owner, id, version, ct);
            return NoContent();
        });

    private async Task<IActionResult> RunAsync(Func<Task<IActionResult>> action)
    {
        try
        {
            return await action();
        }
        catch (CalendarException error)
        {
            return StatusCode(error.Status, new { errorCode = error.Code });
        }
    }
}
