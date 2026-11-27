using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Realtime;

public sealed class ChatUserIdProvider : IUserIdProvider
{
    public string? GetUserId(HubConnectionContext connection) =>
        Guid.TryParse(connection.User?.FindFirst("sub")?.Value, out var id) ? id.ToString() : null;
}

// Online presence is ephemeral, shared by all tabs on this API instance.
public sealed class ChatConnections(TimeProvider clock)
{
    private sealed class Connection(Guid user, DateTimeOffset pulse)
    {
        public Guid User { get; } = user;
        public DateTimeOffset Pulse { get; set; } = pulse;
        public HashSet<Guid> Watching { get; } = [];
        public Dictionary<Guid, DateTimeOffset> LastTyping { get; } = [];
    }

    private readonly object gate = new();
    private readonly Dictionary<string, Connection> connections = [];

    public void Add(string id, Guid user)
    {
        lock (gate)
            connections[id] = new(user, clock.GetUtcNow());
    }

    public void Remove(string id)
    {
        lock (gate)
            connections.Remove(id);
    }

    public void Pulse(string id)
    {
        lock (gate)
            if (connections.TryGetValue(id, out var item))
                item.Pulse = clock.GetUtcNow();
    }

    public bool Online(IReadOnlyList<Guid> users)
    {
        lock (gate)
            return connections.Values.Any(x =>
                users.Contains(x.User) && clock.GetUtcNow() - x.Pulse < TimeSpan.FromSeconds(70)
            );
    }

    public void Watch(string id, Guid conversation)
    {
        lock (gate)
            if (connections.TryGetValue(id, out var item))
            {
                if (item.Watching.Count >= 5 && !item.Watching.Contains(conversation))
                    throw new HubException("TOO_MANY_CONVERSATIONS");
                item.Watching.Add(conversation);
            }
    }

    public void Unwatch(string id, Guid conversation)
    {
        lock (gate)
            if (connections.TryGetValue(id, out var item))
            {
                item.Watching.Remove(conversation);
                item.LastTyping.Remove(conversation);
            }
    }

    public bool CanType(string id, Guid conversation, bool typing)
    {
        lock (gate)
        {
            if (!connections.TryGetValue(id, out var item) || !item.Watching.Contains(conversation))
                return false;
            var now = clock.GetUtcNow();
            if (
                typing
                && item.LastTyping.TryGetValue(conversation, out var last)
                && now - last < TimeSpan.FromSeconds(1)
            )
                return false;
            item.LastTyping[conversation] = now;
            return true;
        }
    }

    public (string Connection, Guid Actor, Guid Conversation)[] Watchers()
    {
        lock (gate)
            return connections.SelectMany(x => x.Value.Watching.Select(id => (x.Key, x.Value.User, id))).ToArray();
    }
}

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
