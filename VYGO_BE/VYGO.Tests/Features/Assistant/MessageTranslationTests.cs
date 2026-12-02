using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Assistant.Contracts;
using VYGO.Api.Features.Assistant.Models;
using VYGO.Api.Features.Assistant.Services;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

// Part of SalesWorkflowTests to reuse its seeded buyer, seller and quotation helpers.
public sealed partial class SalesWorkflowTests
{
    private sealed class CountingClaude(bool enabled = true, string provider = "Anthropic") : ILanguageModelClient
    {
        public List<string> Prompts { get; } = [];
        public string Provider => provider;
        public bool Enabled => enabled;
        public string Model => "test-model";

        public Task<JsonElement> CompleteAsync(
            string system,
            string user,
            IReadOnlyDictionary<string, JsonElement> schema,
            AssistantEffort effort,
            int maxTokens,
            CancellationToken ct
        )
        {
            Prompts.Add(user);
            var source = user[(user.IndexOf("<message>\n", StringComparison.Ordinal) + 10)..];
            source = source[..source.IndexOf("\n</message>", StringComparison.Ordinal)];
            using var document = JsonSerializer.SerializeToDocument(
                new { sourceLanguage = "vi", translation = $"EN: {source}" }
            );
            return Task.FromResult(document.RootElement.Clone());
        }
    }

    private sealed class CountingGoogle(bool enabled = true, string provider = "Google") : IMachineTranslator
    {
        public List<string> Texts { get; } = [];
        public bool Enabled => enabled;
        public string Provider => provider;
        public string Model => provider == "Google" ? GoogleTextTranslator.Name : "opus-mt";

        public Task<(string SourceLanguage, string Text)> TranslateAsync(
            string text,
            string target,
            CancellationToken ct
        )
        {
            Texts.Add(text);
            return Task.FromResult(("vi", $"GOOGLE-{target}: {text}"));
        }
    }

    private static ChatTranslationService Service(
        IServiceProvider provider,
        ILanguageModelClient claude,
        IMachineTranslator google,
        string? translationProvider = null
    ) => Service(provider, claude, [google], translationProvider);

    private static ChatTranslationService Service(
        IServiceProvider provider,
        ILanguageModelClient claude,
        IEnumerable<IMachineTranslator> machines,
        string? translationProvider = null
    ) =>
        new(
            provider.GetRequiredService<VygoDbContext>(),
            provider.GetRequiredService<ISupplierChatService>(),
            provider.GetRequiredService<ISalesService>(),
            claude,
            machines,
            new ConfigurationBuilder()
                .AddInMemoryCollection(
                    new Dictionary<string, string?> { ["Assistant:TranslationProvider"] = translationProvider }
                )
                .Build(),
            TimeProvider.System
        );

    private async Task<T> Translate<T>(
        CountingClaude claude,
        Func<ChatTranslationService, Task<T>> task,
        CountingGoogle? google = null,
        string? translationProvider = null
    )
    {
        using var scope = factory.Services.CreateScope();
        var provider = scope.ServiceProvider;
        var service = Service(provider, claude, google ?? new CountingGoogle(), translationProvider);
        return await task(service);
    }

    private async Task<(Guid Outsider, Guid Conversation, long Message, long Enquiry, long OtherMessage)> SeedChat(
        Guid seller,
        Guid buyer
    )
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var outsider = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            DisplayName = "Outsider",
            CompanyName = "Other buyer",
            UserName = Guid.NewGuid().ToString(),
        };
        db.Add(outsider);
        var profile = await db.SellerProfiles.SingleAsync(x => x.OwnerUserId == seller);
        var conversation = new SupplierConversation
        {
            BuyerId = buyer,
            SellerProfileId = profile.Id,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        var other = new SupplierConversation
        {
            BuyerId = outsider.Id,
            SellerProfileId = profile.Id,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        db.AddRange(conversation, other);
        SupplierChatMessage Message(Guid conversationId, Guid sender, string text) =>
            new()
            {
                ConversationId = conversationId,
                SenderId = sender,
                RequestKey = Guid.NewGuid(),
                Text = text,
                CreatedAt = DateTimeOffset.UtcNow,
            };
        var message = Message(conversation.Id, seller, "Chúng tôi có thể giao 20 tấn trong tháng 3.");
        var enquiry = Message(
            conversation.Id,
            buyer,
            $"Tôi muốn hỏi về sản phẩm: Cà phê Robusta\n/products/{Guid.NewGuid()}\n\nGiá FOB bao nhiêu?"
        );
        var otherMessage = Message(other.Id, outsider.Id, "Tin nhắn riêng của cuộc trò chuyện khác.");
        db.AddRange(message, enquiry, otherMessage);
        await db.SaveChangesAsync();
        return (outsider.Id, conversation.Id, message.Id, enquiry.Id, otherMessage.Id);
    }

    [Fact]
    public async Task ChatTranslation_OnlyParticipants_AndIsStoredOncePerLanguage()
    {
        var f = await Seed();
        var chat = await SeedChat(f.Seller, f.Buyer);
        var claude = new CountingClaude();

        var outsider = await Assert.ThrowsAsync<TradeException>(() =>
            Translate(claude, s => s.TranslateAsync(chat.Outsider, chat.Conversation, chat.Message, "en", default))
        );
        Assert.Equal("CONVERSATION_NOT_FOUND", outsider.Code);
        // A participant cannot reach a message of another conversation through their own conversation id.
        var foreign = await Assert.ThrowsAsync<AssistantException>(() =>
            Translate(claude, s => s.TranslateAsync(f.Buyer, chat.Conversation, chat.OtherMessage, "en", default))
        );
        Assert.Equal("MESSAGE_NOT_FOUND", foreign.Code);
        Assert.Empty(claude.Prompts);

        var first = await Translate(
            claude,
            s => s.TranslateAsync(f.Buyer, chat.Conversation, chat.Message, "en", default)
        );
        Assert.Equal("EN: Chúng tôi có thể giao 20 tấn trong tháng 3.", first.Text);
        Assert.Equal(chat.Message.ToString(), first.MessageId);

        // The seller side and a later request reuse the stored translation instead of calling Claude again.
        var again = await Translate(
            claude,
            s => s.TranslateAsync(f.Seller, chat.Conversation, chat.Message, "en", default)
        );
        Assert.Equal(first.Text, again.Text);
        Assert.Single(claude.Prompts);

        using var scope = factory.Services.CreateScope();
        var stored = await scope
            .ServiceProvider.GetRequiredService<VygoDbContext>()
            .Set<MessageTranslation>()
            .SingleAsync(x => x.SourceKind == TranslationSources.SupplierChat && x.SourceId == chat.Message.ToString());
        Assert.Equal("en", stored.Target);
        Assert.Equal("test-model", stored.Model);
    }

    [Fact]
    public async Task ChatTranslation_ProductEnquiry_TranslatesOnlyTheCaption()
    {
        var f = await Seed();
        var chat = await SeedChat(f.Seller, f.Buyer);
        var claude = new CountingClaude();

        var result = await Translate(
            claude,
            s => s.TranslateAsync(f.Seller, chat.Conversation, chat.Enquiry, "en", default)
        );

        Assert.Equal("EN: Giá FOB bao nhiêu?", result.Text);
        Assert.DoesNotContain("/products/", Assert.Single(claude.Prompts));
    }

    [Fact]
    public async Task DocumentMessageTranslation_FollowsDocumentVisibility()
    {
        var f = await Seed();
        var quote = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq)), "SendQuote");
        quote = await Act(
            f.Buyer,
            await Call(s => s.GetAsync(f.Buyer, quote.Id, default)),
            "Message",
            "Xin giảm giá 5%"
        );
        var message = quote.Events.Last(x => x.Action == "Message");
        Assert.NotEqual(Guid.Empty, message.Id);
        var outsiderId = Guid.NewGuid();
        Guid internalNote;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.Add(
                new ApplicationUser
                {
                    Id = outsiderId,
                    DisplayName = "Outsider",
                    UserName = Guid.NewGuid().ToString(),
                }
            );
            var note = new SalesEvent
            {
                DocumentId = quote.Id,
                ActorId = f.Seller,
                Action = "Message",
                Message = "Ghi chú nội bộ: biên lợi nhuận 12%",
                Internal = true,
                CreatedAt = DateTimeOffset.UtcNow,
            };
            db.Add(note);
            await db.SaveChangesAsync();
            internalNote = note.Id;
        }
        var claude = new CountingClaude();

        var seller = await Translate(
            claude,
            s => s.TranslateDocumentMessageAsync(f.Seller, quote.Id, message.Id, "en", default)
        );
        Assert.Equal("EN: Xin giảm giá 5%", seller.Text);

        // The buyer cannot see the seller's internal note, so cannot translate it either.
        var hidden = await Assert.ThrowsAsync<AssistantException>(() =>
            Translate(claude, s => s.TranslateDocumentMessageAsync(f.Buyer, quote.Id, internalNote, "en", default))
        );
        Assert.Equal("MESSAGE_NOT_FOUND", hidden.Code);
        await Assert.ThrowsAsync<TradeException>(() =>
            Translate(claude, s => s.TranslateDocumentMessageAsync(outsiderId, quote.Id, message.Id, "en", default))
        );
        Assert.Single(claude.Prompts);
    }

    [Fact]
    public async Task ChatTranslation_UsesGoogleTranslate_WhenClaudeIsNotConfigured()
    {
        var f = await Seed();
        var chat = await SeedChat(f.Seller, f.Buyer);
        var claude = new CountingClaude(enabled: false);
        var google = new CountingGoogle();

        var result = await Translate(
            claude,
            s => s.TranslateAsync(f.Buyer, chat.Conversation, chat.Message, "en", default),
            google
        );
        var again = await Translate(
            claude,
            s => s.TranslateAsync(f.Seller, chat.Conversation, chat.Message, "en", default),
            google
        );

        Assert.Equal("GOOGLE-en: Chúng tôi có thể giao 20 tấn trong tháng 3.", result.Text);
        Assert.Equal(result.Text, again.Text);
        Assert.Single(google.Texts);
        Assert.Empty(claude.Prompts);
        using var scope = factory.Services.CreateScope();
        var stored = await scope
            .ServiceProvider.GetRequiredService<VygoDbContext>()
            .Set<MessageTranslation>()
            .SingleAsync(x => x.SourceKind == TranslationSources.SupplierChat && x.SourceId == chat.Message.ToString());
        Assert.Equal(GoogleTextTranslator.Name, stored.Model);
    }

    [Fact]
    public void ChatTranslation_ProviderSelection()
    {
        using var scope = factory.Services.CreateScope();
        var p = scope.ServiceProvider;
        Assert.True(Service(p, new CountingClaude(false), new CountingGoogle()).Enabled);
        Assert.True(Service(p, new CountingClaude(), new CountingGoogle(false)).Enabled);
        Assert.False(Service(p, new CountingClaude(false), new CountingGoogle(false)).Enabled);
        // "Claude" never falls back to Google; "Google" never uses Claude.
        Assert.False(Service(p, new CountingClaude(false), new CountingGoogle(), "Claude").Enabled);
        Assert.False(Service(p, new CountingClaude(), new CountingGoogle(false), "Google").Enabled);
        // Auto skips local Ollama for translation; "Llm" opts in to translating with it.
        var ollama = new CountingClaude(provider: "Ollama");
        Assert.False(Service(p, ollama, new CountingGoogle(false)).Enabled);
        Assert.True(Service(p, ollama, new CountingGoogle(false), "Llm").Enabled);
    }

    [Fact]
    public async Task ChatTranslation_AutoPrefersOpusMtOverGoogle_AndHonoursExplicitProvider()
    {
        var f = await Seed();
        var chat = await SeedChat(f.Seller, f.Buyer);
        var opus = new CountingGoogle(provider: "OpusMt");
        var google = new CountingGoogle();
        using var scope = factory.Services.CreateScope();
        var p = scope.ServiceProvider;

        var auto = await Service(p, new CountingClaude(false), [opus, google])
            .TranslateAsync(f.Buyer, chat.Conversation, chat.Message, "en", default);
        var forced = await Service(p, new CountingClaude(false), [opus, google], "Google")
            .TranslateAsync(f.Buyer, chat.Conversation, chat.Message, "vi", default);

        Assert.Single(opus.Texts);
        Assert.Single(google.Texts);
        Assert.StartsWith("GOOGLE-en", auto.Text);
        Assert.StartsWith("GOOGLE-vi", forced.Text);
        // A stopped OPUS-MT service (not configured) falls through to the next translator in Auto mode.
        Assert.True(Service(p, new CountingClaude(false), [new CountingGoogle(false, "OpusMt"), google]).Enabled);
    }
}
