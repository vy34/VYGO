using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Auth.Security;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Services;

namespace VYGO.Api.Features.Trade.Controllers;

[ApiController, Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller)]
[Route("api/v1/reminders")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class ScheduledRemindersController(ScheduledReminderService service) : ControllerBase
{
    private Guid Owner => Guid.Parse(User.FindFirst("sub")!.Value);

    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct) => Ok(await service.ListAsync(Owner, ct));

    [HttpPost, ValidateCsrf]
    public Task<IActionResult> Create(SaveScheduledReminder request, CancellationToken ct) =>
        RunAsync(async () => StatusCode(201, await service.SaveAsync(Owner, null, request, ct)));

    [HttpPut("{id:guid}"), ValidateCsrf]
    public Task<IActionResult> Update(Guid id, SaveScheduledReminder request, CancellationToken ct) =>
        RunAsync(async () => Ok(await service.SaveAsync(Owner, id, request, ct)));

    [HttpDelete("{id:guid}"), ValidateCsrf]
    public Task<IActionResult> Cancel(Guid id, CancellationToken ct) =>
        RunAsync(async () => Ok(await service.CancelAsync(Owner, id, ct)));

    private async Task<IActionResult> RunAsync(Func<Task<IActionResult>> action)
    {
        try
        {
            return await action();
        }
        catch (TradeException error)
        {
            return StatusCode(error.Status, new { errorCode = error.Code });
        }
    }
}
