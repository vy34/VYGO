using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Realtime;

// Revalidate sessions on every hub invocation, including the periodic heartbeat.
public sealed class ChatSessionFilter(VygoDbContext db, TimeProvider clock) : IHubFilter
{
    public async ValueTask<object?> InvokeMethodAsync(
        HubInvocationContext context,
        Func<HubInvocationContext, ValueTask<object?>> next
    )
    {
        var user = context.Context.User;
        var valid =
            Guid.TryParse(user?.FindFirst("sub")?.Value, out var actor)
            && Guid.TryParse(user?.FindFirst("sid")?.Value, out var sessionId)
            && await (
                from session in db.AuthSessions
                join account in db.Users on session.UserId equals account.Id
                where
                    session.Id == sessionId
                    && session.UserId == actor
                    && session.RevokedAt == null
                    && session.ExpiresAt > clock.GetUtcNow()
                    && session.SecurityStamp == account.SecurityStamp
                select session.Id
            ).AnyAsync(context.Context.ConnectionAborted);
        if (!valid)
        {
            context.Context.Abort();
            throw new HubException("SESSION_EXPIRED");
        }
        return await next(context);
    }
}
