using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace VYGO.Api.Features.Trade.Realtime;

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
