using Microsoft.AspNetCore.SignalR;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Realtime;

public sealed class SupplierChatRealtime(IHubContext<SupplierChatHub> hub, ILogger<SupplierChatRealtime> logger)
    : ISupplierChatRealtime
{
    public async Task ChangedAsync(IReadOnlyList<Guid> recipients, Guid conversationId)
    {
        // SQL is authoritative: a transient socket failure must not fail or duplicate a committed send.
        try
        {
            await hub
                .Clients.Users(recipients.Select(x => x.ToString()))
                .SendAsync("ConversationChanged", new { ConversationId = conversationId });
        }
        catch (Exception error)
        {
            logger.LogWarning(
                error,
                "Chat update delivery failed for {ConversationId}; clients will resync on reconnect.",
                conversationId
            );
        }
    }
}
