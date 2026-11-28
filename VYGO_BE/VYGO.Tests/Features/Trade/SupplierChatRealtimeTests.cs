using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Auth.Services;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Realtime;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

[Collection("Authentication")]
public sealed class SupplierChatRealtimeTests(AuthApiFactory factory)
{
    private async Task<T> Call<T>(Func<ISupplierChatService, Task<T>> action)
    {
        using var scope = factory.Services.CreateScope();
        return await action(scope.ServiceProvider.GetRequiredService<ISupplierChatService>());
    }

    private async Task<(Guid Id, Guid Session, string Token)> User(string role)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var account = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            UserName = Guid.NewGuid().ToString(),
            DisplayName = role,
            SecurityStamp = Guid.NewGuid().ToString(),
        };
        var session = new AuthSession
        {
            UserId = account.Id,
            SecurityStamp = account.SecurityStamp,
            CreatedAt = DateTimeOffset.UtcNow,
            ExpiresAt = DateTimeOffset.UtcNow.AddHours(1),
        };
        db.AddRange(account, session);
        await db.SaveChangesAsync();
        var token = scope
            .ServiceProvider.GetRequiredService<TokenIssuer>()
            .Issue(new(account.Id, role, "chat@example.test", [role]), session)
            .AccessToken;
        return (account.Id, session.Id, token);
    }

    private async Task<Guid> Supplier(Guid seller)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var profile = new SellerProfile
        {
            OwnerUserId = seller,
            DisplayName = "Realtime supplier",
            Status = SellerProfileStatus.Published,
        };
        db.Add(profile);
        await db.SaveChangesAsync();
        return profile.Id;
    }

    private async Task<Socket> Connect(string token)
    {
        var client = factory.Server.CreateWebSocketClient();
        var socket = await client.ConnectAsync(
            new Uri("ws://localhost/api/v1/chat/hub?access_token=" + Uri.EscapeDataString(token)),
            default
        );
        var chat = new Socket(socket);
        await chat.Send(new { protocol = "json", version = 1 });
        await chat.Wait(value => !value.TryGetProperty("type", out _));
        return chat;
    }

    [Fact]
    public async Task SignalR_DeliversChangesTypingPresenceAndReceipts_WithoutLeakingMessageContent()
    {
        var buyer = await User("Buyer");
        var seller = await User("Seller");
        var stranger = await User("Buyer");
        var profile = await Supplier(seller.Id);
        var thread = await Call(chat => chat.StartAsync(buyer.Id, profile, default));
        await using var buyerSocket = await Connect(buyer.Token);
        var offline = await buyerSocket.Invoke("WatchConversation", thread.Id);
        Assert.False(offline.GetProperty("result").GetProperty("online").GetBoolean());
        await using var sellerSocket = await Connect(seller.Token);
        await buyerSocket.Event("PresenceChanged", value => value.GetProperty("online").GetBoolean());
        var deniedBeforeContact = await sellerSocket.Invoke("WatchConversation", thread.Id);
        Assert.Contains("CONVERSATION_NOT_FOUND", deniedBeforeContact.GetProperty("error").GetString());
        await using var outsiderSocket = await Connect(stranger.Token);
        Assert.True((await outsiderSocket.Invoke("WatchConversation", thread.Id)).TryGetProperty("error", out _));
        var message = await Call(chat =>
            chat.SendAsync(
                buyer.Id,
                thread.Id,
                new() { Text = "Private product question", RequestKey = Guid.NewGuid() },
                default
            )
        );
        var changed = await sellerSocket.Event(
            "ConversationChanged",
            value => value.GetProperty("conversationId").GetGuid() == thread.Id
        );
        Assert.Single(changed.EnumerateObject()); // Only the id is pushed; GET must recheck access.
        Assert.True(
            (await sellerSocket.Invoke("WatchConversation", thread.Id))
                .GetProperty("result")
                .GetProperty("online")
                .GetBoolean()
        );
        await buyerSocket.Invoke("Typing", thread.Id, true);
        await sellerSocket.Event("TypingChanged", value => value.GetProperty("isTyping").GetBoolean());
        await buyerSocket.Invoke("Typing", thread.Id, false);
        await sellerSocket.Event("TypingChanged", value => !value.GetProperty("isTyping").GetBoolean());
        await Call(chat => chat.AcknowledgeAsync(seller.Id, thread.Id, new(message.Id, true), default));
        await buyerSocket.Event(
            "ConversationChanged",
            value => value.GetProperty("conversationId").GetGuid() == thread.Id
        );
        Assert.Equal(
            message.Id,
            (await Call(chat => chat.GetAsync(buyer.Id, thread.Id, null, default))).PartnerReceipt.ReadThrough
        );
        // One closed tab must not make the business offline while another is connected.
        await using var sellerTab = await Connect(seller.Token);
        await sellerSocket.Close();
        Assert.True(
            (await buyerSocket.Invoke("WatchConversation", thread.Id))
                .GetProperty("result")
                .GetProperty("online")
                .GetBoolean()
        );
        await sellerTab.Close();
        await buyerSocket.Event("PresenceChanged", value => !value.GetProperty("online").GetBoolean());
        // An unrelated connection receives no notification, even when it guesses the id.
        await outsiderSocket.Invoke("Heartbeat");
        Assert.DoesNotContain(
            outsiderSocket.Received,
            value => value.TryGetProperty("target", out var target) && target.GetString() == "ConversationChanged"
        );
    }

    [Fact]
    public async Task RevokedStaffAndSessions_CannotKeepUsingTheHub()
    {
        var buyer = await User("Buyer");
        var seller = await User("Seller");
        var staff = await User("Seller");
        var profile = await Supplier(seller.Id);
        var thread = await Call(chat => chat.StartAsync(buyer.Id, profile, default));
        await Call(chat =>
            chat.SendAsync(buyer.Id, thread.Id, new() { Text = "Hello", RequestKey = Guid.NewGuid() }, default)
        );
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.Add(
                new SalesTeamMember
                {
                    OrganizationId = seller.Id,
                    UserId = staff.Id,
                    Name = "Staff",
                    Role = "Operator",
                    Active = true,
                    Accepted = true,
                }
            );
            await db.SaveChangesAsync();
        }
        await using var staffSocket = await Connect(staff.Token);
        Assert.True((await staffSocket.Invoke("WatchConversation", thread.Id)).TryGetProperty("result", out _));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            (await db.Set<SalesTeamMember>().SingleAsync(x => x.UserId == staff.Id)).Active = false;
            await db.SaveChangesAsync();
        }
        Assert.Contains(
            "CONVERSATION_NOT_FOUND",
            (await staffSocket.Invoke("Typing", thread.Id, true)).GetProperty("error").GetString()
        );
        Assert.True((await staffSocket.Invoke("WatchConversation", thread.Id)).TryGetProperty("error", out _));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            (await db.AuthSessions.SingleAsync(x => x.Id == staff.Session)).RevokedAt = DateTimeOffset.UtcNow;
            await db.SaveChangesAsync();
        }
        await staffSocket.SendInvocation("Heartbeat");
        var close = await staffSocket.Wait(value => value.TryGetProperty("type", out var type) && type.GetInt32() == 7);
        Assert.False(close.TryGetProperty("allowReconnect", out var reconnect) && reconnect.GetBoolean());
        await Assert.ThrowsAnyAsync<Exception>(() => Connect(staff.Token));
        await Assert.ThrowsAnyAsync<Exception>(() => Connect("invalid-token"));
    }

    [Fact]
    public void Presence_ExpiresSuspendedConnections_AndTracksMultipleTabs()
    {
        var clock = new ChatClock();
        var registry = new ChatConnections(clock);
        var user = Guid.NewGuid();
        registry.Add("tab1", user);
        registry.Add("tab2", user);
        registry.Remove("tab1");
        Assert.True(registry.Online([user]));
        clock.Now += TimeSpan.FromSeconds(71);
        Assert.False(registry.Online([user]));
        registry.Pulse("tab2");
        Assert.True(registry.Online([user]));
        registry.Remove("tab2");
        Assert.False(registry.Online([user]));
    }

    private sealed class ChatClock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = DateTimeOffset.UtcNow;

        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Socket : IAsyncDisposable
    {
        private readonly WebSocket socket;
        private readonly Channel<JsonElement> messages = Channel.CreateUnbounded<JsonElement>();
        private readonly List<JsonElement> backlog = [];
        public List<JsonElement> Received { get; } = [];
        private int sequence;
        private readonly CancellationTokenSource lifetime = new(TimeSpan.FromSeconds(45));
        private readonly Task receive;

        public Socket(WebSocket socket)
        {
            this.socket = socket;
            receive = Receive();
        }

        public async Task Send(object value) =>
            await socket.SendAsync(
                Encoding.UTF8.GetBytes(JsonSerializer.Serialize(value) + '\u001e'),
                WebSocketMessageType.Text,
                true,
                lifetime.Token
            );

        public async Task<string> SendInvocation(string method, params object[] args)
        {
            var id = (++sequence).ToString();
            await Send(
                new
                {
                    type = 1,
                    invocationId = id,
                    target = method,
                    arguments = args,
                }
            );
            return id;
        }

        public async Task<JsonElement> Invoke(string method, params object[] args)
        {
            var id = await SendInvocation(method, args);
            return await Wait(value =>
                value.TryGetProperty("invocationId", out var invocation) && invocation.GetString() == id
            );
        }

        public async Task<JsonElement> Event(string target, Func<JsonElement, bool> predicate)
        {
            var value = await Wait(value =>
                value.TryGetProperty("target", out var name)
                && name.GetString() == target
                && predicate(value.GetProperty("arguments")[0])
            );
            return value.GetProperty("arguments")[0];
        }

        public async Task<JsonElement> Wait(Func<JsonElement, bool> predicate)
        {
            var index = backlog.FindIndex(value => predicate(value));
            if (index >= 0)
            {
                var value = backlog[index];
                backlog.RemoveAt(index);
                return value;
            }
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            while (true)
            {
                var value = await messages.Reader.ReadAsync(timeout.Token);
                Received.Add(value);
                if (predicate(value))
                    return value;
                backlog.Add(value);
            }
        }

        private async Task Receive()
        {
            var bytes = new byte[16384];
            var pending = "";
            try
            {
                while (socket.State == WebSocketState.Open)
                {
                    var result = await socket.ReceiveAsync(bytes, lifetime.Token);
                    if (result.MessageType == WebSocketMessageType.Close)
                        break;
                    pending += Encoding.UTF8.GetString(bytes, 0, result.Count);
                    int boundary;
                    while ((boundary = pending.IndexOf('\u001e')) >= 0)
                    {
                        var json = pending[..boundary];
                        pending = pending[(boundary + 1)..];
                        using var parsed = JsonDocument.Parse(json);
                        await messages.Writer.WriteAsync(parsed.RootElement.Clone(), lifetime.Token);
                    }
                }
            }
            catch (Exception) when (lifetime.IsCancellationRequested || socket.State != WebSocketState.Open) { }
            finally
            {
                messages.Writer.TryComplete();
            }
        }

        public async Task Close()
        {
            if (socket.State == WebSocketState.Open)
                await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "Test done", lifetime.Token);
        }

        public async ValueTask DisposeAsync()
        {
            await Close();
            lifetime.Cancel();
            socket.Dispose();
            try
            {
                await receive;
            }
            catch (OperationCanceledException) { }
            lifetime.Dispose();
        }
    }
}
