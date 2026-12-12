using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Features.Workspace.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class CatalogTests
{
    [Fact]
    public async Task SellerCustomers_MatchSavedBuyerCriteriaWithoutPurchaseHistory()
    {
        var seller = await Account();
        var buyer = await Account("Buyer");
        using var sellerClient = seller.Client;
        using var buyerClient = buyer.Client;
        var supplier = await Profile(sellerClient);
        var rice = await Create(sellerClient, Body("Gạo trắng", category: "rice"));
        Assert.Equal(HttpStatusCode.OK, (await Publish(sellerClient, rice)).StatusCode);

        const string onboarding = "/api/v1/onboarding/Buyer";
        var connect = $"/api/v1/conversations/from-buyer-recommendation/{buyer.Owner}";
        object Draft(string[] categories, string verificationLevel = "0", bool requireVerifiedL3Scope = false) =>
            new
            {
                profile = new
                {
                    companyName = "Doanh nghiệp tìm gạo",
                    country = "VN",
                    destination = "JP",
                    contactName = "Test Buyer",
                    contactEmail = "buyer@onboarding.test",
                    categories,
                    quantity = "1",
                    unit = "tons",
                    frequency = "monthly",
                    verificationLevel,
                    requireVerifiedL3Scope,
                },
                step = 3,
            };
        async Task<SellerCustomerLead[]> Leads() =>
            (await sellerClient.GetFromJsonAsync<SellerCustomerInsights>("/api/v1/workspaces/seller/customers"))!
                .Leads.Where(lead => lead.BuyerId == buyer.Owner)
                .ToArray();
        async Task<CompletionResponse> SaveCriteria(object draft, string expectedVersion)
        {
            var response = await buyerClient.PostAsJsonAsync(
                $"{onboarding}/complete",
                new
                {
                    draft,
                    confirmed = true,
                    expectedVersion,
                }
            );
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return (await response.Content.ReadFromJsonAsync<CompletionResponse>())!;
        }

        string[] categories = ["coffee", "pepper", "fruit", "seafood", "processed", "cashew", "rice"];
        var initial = Draft(categories);
        var savedDraft = await buyerClient.PutAsJsonAsync(onboarding, new { draft = initial });
        Assert.Equal(HttpStatusCode.OK, savedDraft.StatusCode);
        Assert.Empty(await Leads());
        Assert.Equal(HttpStatusCode.NotFound, (await sellerClient.PostAsync(connect, null)).StatusCode);

        var version = (await savedDraft.Content.ReadFromJsonAsync<OnboardingResponse>())!.Version;
        var saved = await SaveCriteria(initial, version);
        var lead = Assert.Single(await Leads());
        Assert.Equal(
            ("Prospect", "Connect", 0, true),
            (lead.Stage, lead.NextAction, lead.MarketOrders, lead.CanConnect)
        );
        Assert.Equal("rice", Assert.Single(lead.Categories).Code);
        Assert.Contains("Gạo trắng", lead.MatchingProducts);
        var demand = Assert.IsType<CustomerDeclaredDemand>(lead.DeclaredDemand);
        Assert.Equal(("1", "tons", "monthly"), (demand.Quantity, demand.Unit, demand.Frequency));
        Assert.Equal("rice", Assert.Single(demand.Categories!).Code);
        var buyerMatching = (await buyerClient.GetFromJsonAsync<MatchingResponse>("/api/v1/matching"))!;
        Assert.Equal(categories, buyerMatching.Categories);
        Assert.Equal(buyerMatching.Categories, demand.RequestedCategoryCodes);
        Assert.Equal(HttpStatusCode.OK, (await sellerClient.PostAsync(connect, null)).StatusCode);
        Assert.Equal("ContinueChat", Assert.Single(await Leads()).NextAction);

        var verified = await SaveCriteria(Draft(categories, verificationLevel: "1"), saved.Onboarding.Version);
        Assert.Empty(await Leads());
        Assert.Equal(HttpStatusCode.NotFound, (await sellerClient.PostAsync(connect, null)).StatusCode);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var storefront = db.SellerProfiles.Where(p => p.Id == supplier.Profile.Id);
        var verifiedAt = DateTimeOffset.UtcNow;
        await storefront.ExecuteUpdateAsync(update =>
            update.SetProperty(p => p.TrustLevel, 1).SetProperty(p => p.VerifiedAt, verifiedAt)
        );
        Assert.Single(await Leads());

        var strict = await SaveCriteria(
            Draft(categories, verificationLevel: "1", requireVerifiedL3Scope: true),
            verified.Onboarding.Version
        );
        Assert.Empty(await Leads());
        await storefront.ExecuteUpdateAsync(update => update.SetProperty(p => p.TrustLevel, 3));
        var grant = new VerificationCase
        {
            OwnerId = seller.Owner,
            SellerProfileId = supplier.Profile.Id,
            RequestedLevel = 3,
            Status = "Approved",
            CreatedAt = DateTimeOffset.UtcNow,
            ValidUntil = DateTimeOffset.UtcNow.AddDays(1),
            SnapshotJson = """{"l3Category":"rice","l3Country":"VN"}""",
        };
        db.VerificationCases.Add(grant);
        await db.SaveChangesAsync();
        Assert.Empty(await Leads());

        grant.SnapshotJson = """{"l3Category":"coffee","l3Country":"JP"}""";
        await db.SaveChangesAsync();
        Assert.Empty(await Leads());

        grant.SnapshotJson = """{"l3Category":"rice","l3Country":"JP"}""";
        await db.SaveChangesAsync();
        Assert.Equal("rice", Assert.Single(Assert.Single(await Leads()).Categories).Code);
        Assert.Equal(HttpStatusCode.OK, (await sellerClient.PostAsync(connect, null)).StatusCode);

        await SaveCriteria(Draft(["coffee"]), strict.Onboarding.Version);
        Assert.Empty(await Leads());
        Assert.Equal(HttpStatusCode.NotFound, (await sellerClient.PostAsync(connect, null)).StatusCode);
    }

    [Fact]
    public async Task PurchaseRecommendations_MatchAcrossSellers_ByDefault_AndStopWhenBuyerSuspended()
    {
        var seller = await Account();
        var previousSeller = await Account();
        var buyer = await Account("Buyer");
        using var sellerClient = seller.Client;
        using var previousClient = previousSeller.Client;
        using var buyerClient = buyer.Client;
        var sellerProfile = await Profile(sellerClient);
        var previousProfile = await Profile(previousClient);
        var rice = await Create(sellerClient, Body("Gạo trắng", category: "rice"));
        Assert.Equal(HttpStatusCode.OK, (await Publish(sellerClient, rice)).StatusCode);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var rfq = new Rfq
        {
            BuyerId = buyer.Owner,
            SellerProfileId = previousProfile.Profile.Id,
            BuyerName = "Buyer",
            SellerName = "Previous seller",
            Subject = "Mua gạo",
            RequestKey = Guid.NewGuid(),
            RequestFingerprint = new string('A', 64),
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        var order = new SalesDocument
        {
            OrganizationId = previousSeller.Owner,
            BuyerId = buyer.Owner,
            SellerProfileId = previousProfile.Profile.Id,
            RfqId = rfq.Id,
            Kind = "Order",
            State = "Closed",
            Number = "REC-" + Guid.NewGuid().ToString("N"),
            Lines =
            [
                new()
                {
                    Name = "Gạo",
                    PurchasedCategoryCode = "rice",
                    Quantity = 1,
                    CompletedAcceptedQuantity = 1,
                },
                new()
                {
                    Position = 1,
                    Name = "Tiêu",
                    PurchasedCategoryCode = "pepper",
                    Quantity = 1,
                },
            ],
        };
        db.AddRange(
            rfq,
            order,
            new OnboardingRecord
            {
                OwnerId = buyer.Owner,
                Role = "Buyer",
                Completed = true,
                DraftJson = JsonSerializer.Serialize(
                    new
                    {
                        profile = new
                        {
                            companyName = "Doanh nghiệp mua gạo",
                            category = "coffee",
                            verificationLevel = "0",
                        },
                    }
                ),
                UpdatedAt = DateTimeOffset.UtcNow,
            }
        );
        await db.SaveChangesAsync();

        const string suggestionsPath = "/api/v1/workspaces/seller/potential-buyers";
        var connectionPath = $"/api/v1/conversations/from-buyer-recommendation/{buyer.Owner}";
        async Task<BuyerRecommendation[]> Suggestions() =>
            (await sellerClient.GetFromJsonAsync<BuyerRecommendation[]>(suggestionsPath))!;

        Assert.Equal(HttpStatusCode.NotFound, (await sellerClient.PostAsync(connectionPath, null)).StatusCode);
        Assert.DoesNotContain(await Suggestions(), item => item.BuyerId == buyer.Owner);

        order.CompletedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync();
        var suggestion = Assert.Single(await Suggestions(), item => item.BuyerId == buyer.Owner);
        Assert.Equal("Doanh nghiệp mua gạo", suggestion.CompanyName);
        Assert.Equal("rice", Assert.Single(suggestion.Categories).Code);
        async Task<SellerCustomerLead> Lead() =>
            Assert.Single(
                (
                    await sellerClient.GetFromJsonAsync<SellerCustomerInsights>("/api/v1/workspaces/seller/customers")
                )!.Leads,
                item => item.BuyerId == buyer.Owner
            );
        var lead = await Lead();
        Assert.Equal("Doanh nghiệp mua gạo", lead.CompanyName);
        Assert.Equal(
            ("Prospect", "Connect", 1, true),
            (lead.Stage, lead.NextAction, lead.MarketOrders, lead.CanConnect)
        );
        Assert.Equal("rice", Assert.Single(lead.Categories).Code);
        Assert.Contains("Gạo trắng", lead.MatchingProducts);
        var buyerOverview = (await buyerClient.GetFromJsonAsync<MatchingResponse>("/api/v1/matching/overview"))!;
        Assert.Contains(buyerOverview.Items, item => item.SellerId == sellerProfile.Profile.Id);
        var buyerMatches = (await buyerClient.GetFromJsonAsync<MatchingResponse>("/api/v1/matching"))!;
        Assert.Equal(buyerMatches.TotalCount, buyerOverview.SavedCriteriaTotalCount);

        var started = await sellerClient.PostAsync(connectionPath, null);
        Assert.Equal(HttpStatusCode.OK, started.StatusCode);
        var thread = (await started.Content.ReadFromJsonAsync<SupplierConversationResponse>())!;
        Assert.Empty(thread.Messages);
        var connected = await Lead();
        Assert.Equal(("ContinueChat", (Guid?)thread.Id), (connected.NextAction, connected.ConversationId));
        var retry = await sellerClient.PostAsync(connectionPath, null);
        Assert.Equal(thread.Id, (await retry.Content.ReadFromJsonAsync<SupplierConversationResponse>())!.Id);
        var threadPath = $"/api/v1/conversations/{thread.Id}";
        Assert.Equal(HttpStatusCode.NotFound, (await buyerClient.GetAsync(threadPath)).StatusCode);
        Assert.Equal(
            HttpStatusCode.OK,
            (
                await sellerClient.PostAsJsonAsync(
                    $"{threadPath}/messages",
                    new SupplierChatSendRequest
                    {
                        Text = "Chào bạn, bên tôi có gạo trắng.",
                        RequestKey = Guid.NewGuid(),
                    }
                )
            ).StatusCode
        );
        Assert.Equal(HttpStatusCode.OK, (await buyerClient.GetAsync(threadPath)).StatusCode);

        await db
            .Users.Where(u => u.Id == buyer.Owner)
            .ExecuteUpdateAsync(change => change.SetProperty(u => u.BusinessSuspended, true));
        Assert.DoesNotContain(await Suggestions(), item => item.BuyerId == buyer.Owner);
        Assert.Equal(HttpStatusCode.NotFound, (await sellerClient.PostAsync(connectionPath, null)).StatusCode);
        Assert.False((await sellerClient.GetFromJsonAsync<SupplierConversationResponse>(threadPath))!.CanSend);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (
                await sellerClient.PostAsJsonAsync(
                    $"{threadPath}/messages",
                    new SupplierChatSendRequest
                    {
                        Text = "Gửi tiếp khi người mua bị tạm ngưng.",
                        RequestKey = Guid.NewGuid(),
                    }
                )
            ).StatusCode
        );
    }

    [Fact]
    public async Task SellerCustomers_FollowTheBuyerThroughRequestQuoteAndOrder()
    {
        var seller = await Account();
        var buyer = await Account("Buyer");
        using var sellerClient = seller.Client;
        using var buyerClient = buyer.Client;
        var profile = await Profile(sellerClient);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var now = DateTimeOffset.UtcNow;
        var rfq = new Rfq
        {
            BuyerId = buyer.Owner,
            SellerProfileId = profile.Profile.Id,
            BuyerName = "Công ty khách quen",
            SellerName = "Seller",
            Subject = "Hỏi giá cà phê",
            Number = "RFQ-" + Guid.NewGuid().ToString("N")[..8],
            Status = "Open",
            RequestKey = Guid.NewGuid(),
            RequestFingerprint = new string('B', 64),
            CreatedAt = now,
            UpdatedAt = now,
        };
        db.Add(rfq);
        await db.SaveChangesAsync();

        async Task<SellerCustomerLead> Lead() =>
            Assert.Single(
                (
                    await sellerClient.GetFromJsonAsync<SellerCustomerInsights>("/api/v1/workspaces/seller/customers")
                )!.Leads,
                item => item.BuyerId == buyer.Owner
            );
        var requested = await Lead();
        Assert.Equal(
            ("Requested", "RespondRequest", 1),
            (requested.Stage, requested.NextAction, requested.OpenRequests)
        );
        Assert.False(string.IsNullOrWhiteSpace(requested.CompanyName));
        Assert.Equal(rfq.Id, requested.LatestRequest!.Id);

        var quote = new SalesDocument
        {
            OrganizationId = seller.Owner,
            BuyerId = buyer.Owner,
            SellerProfileId = profile.Profile.Id,
            RfqId = rfq.Id,
            Kind = "Quotation",
            State = "Published",
            Number = "Q-" + Guid.NewGuid().ToString("N")[..8],
            Total = 1_000_000,
            ValidUntil = now.AddDays(5),
            CreatedAt = now,
            UpdatedAt = now,
        };
        quote.RootId = quote.Id;
        db.Add(quote);
        await db.SaveChangesAsync();
        var quoted = await Lead();
        Assert.Equal(("Quoted", "FollowUpQuote", 1), (quoted.Stage, quoted.NextAction, quoted.PendingQuotes));

        quote.State = "Accepted";
        var order = new SalesDocument
        {
            OrganizationId = seller.Owner,
            BuyerId = buyer.Owner,
            SellerProfileId = profile.Profile.Id,
            RfqId = rfq.Id,
            Kind = "Order",
            State = "Closed",
            Number = "SO-" + Guid.NewGuid().ToString("N")[..8],
            Total = 2_500_000,
            CompletedAt = now.AddDays(-120),
            CreatedAt = now.AddDays(-130),
            UpdatedAt = now,
        };
        order.RootId = order.Id;
        rfq.Status = "Closed";
        db.Add(order);
        await db.SaveChangesAsync();
        var customer = await Lead();
        Assert.Equal(
            ("Customer", "Reconnect", 1, 1),
            (customer.Stage, customer.NextAction, customer.CompletedOrders, customer.WonQuotes)
        );
        Assert.Equal(2_500_000, Assert.Single(customer.CompletedValue).Amount);
    }
}
