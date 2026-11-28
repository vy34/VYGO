using Microsoft.AspNetCore.SignalR;

namespace VYGO.Api.Features.Trade.Realtime;

public sealed class ChatUserIdProvider : IUserIdProvider
{
    public string? GetUserId(HubConnectionContext connection) =>
        Guid.TryParse(connection.User?.FindFirst("sub")?.Value, out var id) ? id.ToString() : null;
}
