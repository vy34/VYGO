using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using VYGO.Api.Features.Assistant.Contracts;
using VYGO.Api.Features.Assistant.Services;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

// Part of SalesWorkflowTests to reuse its seeded buyer, seller and RFQ.
public sealed partial class SalesWorkflowTests
{
    private sealed class DraftingModel(Func<string, object>? answer = null, bool fail = false) : ILanguageModelClient
    {
        public List<string> Prompts { get; } = [];
        public string Provider => "Anthropic";
        public bool Enabled => true;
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
            if (fail)
                throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
            using var document = JsonSerializer.SerializeToDocument(answer!(user));
            return Task.FromResult(document.RootElement.Clone());
        }
    }

    private async Task<T> Draft<T>(ILanguageModelClient model, Func<QuotationAssistantService, Task<T>> task)
    {
        using var scope = factory.Services.CreateScope();
        var provider = scope.ServiceProvider;
        var service = new QuotationAssistantService(
            provider.GetRequiredService<VygoDbContext>(),
            provider.GetRequiredService<ITradeService>(),
            model,
            TimeProvider.System,
            NullLogger<QuotationAssistantService>.Instance
        );
        return await task(service);
    }

    private async Task SeedPricedOrder(Guid organization, Guid buyer, Guid rfq, decimal unitPrice, string number)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var profile = await db.Rfqs.Where(x => x.Id == rfq).Select(x => x.SellerProfileId).SingleAsync();
        var id = Guid.NewGuid();
        db.Add(
            new SalesDocument
            {
                Id = id,
                RootId = id,
                OrganizationId = organization,
                BuyerId = buyer,
                SellerProfileId = profile,
                RfqId = rfq,
                Kind = "Order",
                Number = number,
                State = "Confirmed",
                Currency = "VND",
                CreatedAt = DateTimeOffset.UtcNow.AddDays(-5),
                UpdatedAt = DateTimeOffset.UtcNow.AddDays(-5),
                Lines =
                [
                    new()
                    {
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 10,
                        UnitPrice = unitPrice,
                        Net = unitPrice * 10,
                        Total = unitPrice * 10,
                    },
                ],
            }
        );
        await db.SaveChangesAsync();
    }

    private async Task<Guid> SeedQuotableRfq()
    {
        var (seller, buyer, rfq) = await Seed();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var row = await db.Rfqs.SingleAsync(x => x.Id == rfq);
            row.ItemsJson = JsonSerializer.Serialize(
                new[]
                {
                    new RfqItemRequest
                    {
                        Name = "Coffee",
                        Quantity = 10,
                        Unit = "tons",
                        Specifications = "Robusta grade 1",
                    },
                    new RfqItemRequest
                    {
                        Name = "Black pepper",
                        Quantity = 2,
                        Unit = "tons",
                    },
                }
            );
            row.TermsJson = JsonSerializer.Serialize(
                new RfqTerms
                {
                    Currency = "VND",
                    Destination = "Binh Duong",
                    PaymentTerms = "30% deposit",
                }
            );
            await db.SaveChangesAsync();
        }
        var tag = Guid.NewGuid().ToString("N")[..8];
        await SeedPricedOrder(seller, buyer, rfq, 1_000_000, $"A-{tag}-1");
        await SeedPricedOrder(seller, buyer, rfq, 1_100_000, $"A-{tag}-2");
        await SeedPricedOrder(seller, buyer, rfq, 1_200_000, $"A-{tag}-3");
        // Another seller's much higher price must never reach this seller's suggestion or prompt.
        var (otherSeller, otherBuyer, otherRfq) = await Seed();
        await SeedPricedOrder(otherSeller, otherBuyer, otherRfq, 9_900_000, $"B-{tag}-1");
        Seller = seller;
        Buyer = buyer;
        return rfq;
    }

    private Guid Seller { get; set; }
    private Guid Buyer { get; set; }

    [Fact]
    public async Task Quotation_assistant_suggests_prices_from_own_history_and_clamps_the_model()
    {
        var rfq = await SeedQuotableRfq();
        var model = new DraftingModel(_ => new
        {
            lines = new object[]
            {
                new
                {
                    index = 0,
                    unitPrice = 50_000_000m,
                    specifications = "Robusta grade 1, 18 screen",
                    rationale = "Repeat buyer volume.",
                },
                new
                {
                    index = 1,
                    unitPrice = 3_000_000m,
                    specifications = "",
                    rationale = "",
                },
            },
            notes = "Kính gửi Quý khách, chúng tôi xin gửi báo giá.",
            paymentTerms = "30% đặt cọc, 70% khi nhận hàng",
            packaging = "Bao PP 60 kg",
            deliveryLeadDays = 14,
            validityDays = 400,
            internalSummary = "Room to negotiate 5%.",
            warnings = new[] { "Check pepper stock." },
        });

        var draft = await Draft(model, s => s.DraftAsync(Seller, rfq, new QuotationDraftRequest(), default));

        Assert.True(draft.AiGenerated);
        Assert.Equal("VND", draft.Currency);
        var coffee = draft.Lines[0];
        Assert.Equal(3, coffee.Price.History.Count);
        Assert.Equal(1_200_000, coffee.Price.History.Max);
        Assert.Equal(coffee.Price.High, coffee.UnitPrice);
        Assert.Equal("Robusta grade 1, 18 screen", coffee.Specifications);
        // No evidence for pepper: the model's price is discarded and the seller must enter one.
        Assert.Null(draft.Lines[1].UnitPrice);
        Assert.Contains(draft.Warnings, w => w.Contains("Black pepper"));
        Assert.Contains("Check pepper stock.", draft.Warnings);
        Assert.Equal(14, draft.DeliveryLeadDays);
        Assert.Equal(90, draft.ValidityDays);
        Assert.DoesNotContain("9900000", model.Prompts.Single());
    }

    [Fact]
    public async Task Quotation_assistant_falls_back_to_computed_prices_when_the_model_fails()
    {
        var rfq = await SeedQuotableRfq();

        var draft = await Draft(
            new DraftingModel(fail: true),
            s => s.DraftAsync(Seller, rfq, new QuotationDraftRequest { Language = "en" }, default)
        );

        Assert.False(draft.AiGenerated);
        Assert.Equal(1_100_000, draft.Lines[0].UnitPrice);
        Assert.Equal("30% deposit", draft.PaymentTerms);
        Assert.StartsWith("The AI assistant is unavailable", draft.Warnings[0]);
    }

    [Fact]
    public async Task Quotation_assistant_is_for_the_receiving_seller_only()
    {
        var rfq = await SeedQuotableRfq();
        var model = new DraftingModel(_ => new { });

        var buyer = await Assert.ThrowsAsync<AssistantException>(() =>
            Draft(model, s => s.DraftAsync(Buyer, rfq, new QuotationDraftRequest(), default))
        );
        var (outsider, _, _) = await Seed();
        var stranger = await Assert.ThrowsAsync<TradeException>(() =>
            Draft(model, s => s.DraftAsync(outsider, rfq, new QuotationDraftRequest(), default))
        );

        Assert.Equal(403, buyer.Status);
        Assert.Equal(404, stranger.Status);
        Assert.Empty(model.Prompts);
    }
}
