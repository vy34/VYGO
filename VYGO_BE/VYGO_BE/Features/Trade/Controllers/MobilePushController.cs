using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Controllers;

[ApiController, Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller + "," + UserRoles.Admin)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class MobilePushController(VygoDbContext db, TimeProvider clock) : ControllerBase
{
    public sealed record Registration(
        [Required, MaxLength(512), RegularExpression("[!-~]+")] string Token,
        [RegularExpression("vi|en")] string? Locale
    );

    [HttpPut("api/v1/mobile/notification-push")]
    [HttpPut("api/v1/mobile/order-push")]
    public async Task<IActionResult> Register(Registration request, CancellationToken ct)
    {
        var sessionId = Guid.Parse(User.FindFirst("sid")!.Value);
        var userId = Guid.Parse(User.FindFirst("sub")!.Value);
        var now = clock.GetUtcNow();
        var devices = db.Set<OrderPushDevice>().Where(x => x.Token == request.Token);
        Task<int> UpdateRegistration() => devices.ExecuteUpdateAsync(
            set => set.SetProperty(x => x.SessionId, sessionId)
                .SetProperty(x => x.Locale, x => request.Locale ?? x.Locale)
                .SetProperty(x => x.RegisteredAt, x =>
                    db.AuthSessions.Any(s => s.Id == x.SessionId && s.UserId == userId) ? x.RegisteredAt : now),
            ct
        );

        if (await UpdateRegistration() != 0)
            return NoContent();

        db.Add(new OrderPushDevice { Token = request.Token, SessionId = sessionId, RegisteredAt = now, Locale = request.Locale ?? "vi" });
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 })
        {
            await UpdateRegistration();
        }
        return NoContent();
    }
}
