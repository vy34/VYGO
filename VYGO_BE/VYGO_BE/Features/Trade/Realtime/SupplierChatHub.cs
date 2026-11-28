using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Realtime;

[Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller)]
public sealed class SupplierChatHub(ISupplierChatService chat, ChatConnections connections) : Hub
{
    private Guid Actor => Guid.Parse(Context.User!.FindFirst("sub")!.Value);

    public override async Task OnConnectedAsync()
    {
        connections.Add(Context.ConnectionId, Actor);
        await NotifyPresence();
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        connections.Remove(Context.ConnectionId);
        await NotifyPresence();
        await base.OnDisconnectedAsync(exception);
    }

    public async Task<object> WatchConversation(Guid id)
    {
        try
        {
            var access = await chat.AccessAsync(Actor, id, Context.ConnectionAborted);
            connections.Watch(Context.ConnectionId, id);
            return new { ConversationId = id, Online = connections.Online(access.PartnerIds) };
        }
        catch (TradeException error)
        {
            throw new HubException(error.Code);
        }
    }

    public Task UnwatchConversation(Guid id)
    {
        connections.Unwatch(Context.ConnectionId, id);
        return Task.CompletedTask;
    }

    public async Task Heartbeat()
    {
        connections.Pulse(Context.ConnectionId);
        // Refresh presence even after a tab was suspended without a clean disconnect.
        await NotifyPresence();
        foreach (var watcher in connections.Watchers().Where(x => x.Connection == Context.ConnectionId))
        {
            try
            {
                var access = await chat.AccessAsync(Actor, watcher.Conversation, Context.ConnectionAborted);
                await Clients.Caller.SendAsync(
                    "PresenceChanged",
                    new { ConversationId = watcher.Conversation, Online = connections.Online(access.PartnerIds) },
                    Context.ConnectionAborted
                );
            }
            catch (TradeException)
            {
                connections.Unwatch(Context.ConnectionId, watcher.Conversation);
            }
        }
    }

    public async Task Typing(Guid id, bool typing)
    {
        if (!connections.CanType(Context.ConnectionId, id, typing))
            return;
        try
        {
            var access = await chat.AccessAsync(Actor, id, Context.ConnectionAborted);
            await Clients
                .Users(access.PartnerIds.Select(x => x.ToString()))
                .SendAsync(
                    "TypingChanged",
                    new
                    {
                        ConversationId = id,
                        ActorId = Actor,
                        IsTyping = typing,
                    },
                    Context.ConnectionAborted
                );
        }
        catch (TradeException error)
        {
            throw new HubException(error.Code);
        }
    }

    private async Task NotifyPresence()
    {
        foreach (var watcher in connections.Watchers())
        {
            try
            {
                // Team membership is checked again; revoked staff receive no private presence updates.
                var access = await chat.AccessAsync(watcher.Actor, watcher.Conversation, CancellationToken.None);
                if (access.PartnerIds.Contains(Actor))
                    await Clients
                        .Client(watcher.Connection)
                        .SendAsync(
                            "PresenceChanged",
                            new
                            {
                                ConversationId = watcher.Conversation,
                                Online = connections.Online(access.PartnerIds),
                            }
                        );
            }
            catch (TradeException)
            {
                connections.Unwatch(watcher.Connection, watcher.Conversation);
            }
        }
    }
}
