using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Workspace.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

[Collection("Authentication")]
public sealed class TradeTests(AuthApiFactory factory)
{
    private async Task<(HttpClient Client, Guid Owner)> Account(string role = "Buyer", bool onboard = true)
    {
        var client = factory.NewClient();
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        var response = await client.PostAsJsonAsync(
            "/api/v1/auth/register",
            new
            {
                displayName = "Trade Test",
                companyName = "Trade Test Company",
                email = $"{Guid.NewGuid():N}@trade.test",
                password = "Vygo_Test!2026",
                role,
            }
        );
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
        if (role == "Buyer" && onboard)
        {
            var done = await client.PostAsJsonAsync(
                "/api/v1/onboarding/Buyer/complete",
                new
                {
                    confirmed = true,
                    draft = new
                    {
                        profile = new
                        {
                            companyName = "Trade Test Company",
                            contactName = "Trade Buyer",
                            country = "FR",
                            contactEmail = "buyer@trade.test",
                            category = "coffee",
                            quantity = "5",
                            unit = "tons",
                            frequency = "monthly",
                            verificationLevel = "0",
                            certificates = new[] { "ISO 22000" },
                        },
                    },
                }
            );
            Assert.Equal(HttpStatusCode.OK, done.StatusCode);
        }
        return (client, auth.User.Id);
    }

    private async Task<SellerProfileResponse> Profile(HttpClient seller, string category = "coffee")
    {
        var response = await seller.PostAsJsonAsync(
            "/api/v1/seller/profile",
            new SaveSellerProfileRequest
            {
                DisplayName = "Trade Supplier",
                Province = "Đắk Lắk",
                SellerType = "Company",
                DescriptionVi = "Supplier for matching and RFQ integration tests.",
                Categories = [category],
                Markets = ["EU"],
                IsPublished = true,
            }
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
    }

    private static CreateRfqRequest Request(
        Guid seller,
        Guid? key = null,
        string message = "Please provide availability and terms for this coffee."
    ) =>
        new()
        {
            SellerId = seller,
            RequestKey = key ?? Guid.NewGuid(),
            Subject = "Coffee sourcing request",
            Message = message,
            Terms = new() { Destination = "Buyer warehouse", Market = "Domestic" },
            Items =
            [
                new()
                {
                    Name = "Coffee",
                    Quantity = 5,
                    Unit = "tons",
                    Specifications = "ISO 22000 scope requested",
                },
            ],
        };

    private static async Task<RfqResponse> Create(HttpClient buyer, CreateRfqRequest request)
    {
        var response = await buyer.PostAsJsonAsync("/api/v1/rfqs", request);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<RfqResponse>())!;
    }

    [Fact]
    public async Task Sourcing_BuyerListFiltersByPeriod_AndTracksOpenPostAcrossPeriods()
    {
        const string requests = "/api/v1/sourcing/requests";
        var buyer = await Account();
        using var client = buyer.Client;
        var now = DateTimeOffset.UtcNow;
        SourcingRequest Post(int ageInMonths, bool open = false) => new()
        {
            Id = Guid.NewGuid(),
            BuyerId = buyer.Owner,
            ProductName = "Coffee",
            CategoryCode = "coffee",
            CreatedAt = now.AddMonths(-ageInMonths),
            ClosedAt = open ? null : now,
        };

        var recent = Post(2);
        var earlier = Post(8);
        var open = Post(18, open: true);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.AddRange(recent, earlier, open);
            await db.SaveChangesAsync();
        }

        var halfYear = (await client.GetFromJsonAsync<BuyerSourcingRequestPage>($"{requests}?months=6"))!;
        Assert.Equal(recent.Id, Assert.Single(halfYear.Items).Id);
        Assert.Equal(open.Id, halfYear.OpenRequestId);
        var year = (await client.GetFromJsonAsync<BuyerSourcingRequestPage>($"{requests}?months=12"))!;
        Assert.Equal(new[] { recent.Id, earlier.Id }, year.Items.Select(item => item.Id));
        var all = (await client.GetFromJsonAsync<BuyerSourcingRequestPage>(requests))!;
        Assert.Equal(new[] { open.Id, recent.Id, earlier.Id }, all.Items.Select(item => item.Id));
        using var closed = await client.PostAsync($"{requests}/{open.Id}/close", null);
        closed.EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Sourcing_SellerCustomerInsightsFilterOpenDemandByPeriod()
    {
        const string path = "/api/v1/workspaces/seller/customers";
        var seller = await Account("Seller");
        var buyer = await Account();
        var otherBuyer = await Account();
        using var sellerClient = seller.Client;
        using var buyerClient = buyer.Client;
        using var otherBuyerClient = otherBuyer.Client;
        await Profile(sellerClient, "cashew");

        var now = DateTimeOffset.UtcNow;
        SourcingRequest Post(Guid buyerId, int ageInMonths) => new()
        {
            Id = Guid.NewGuid(),
            BuyerId = buyerId,
            ProductName = "Cashews",
            CategoryCode = "cashew",
            Quantity = 1,
            Unit = "tons",
            CreatedAt = now.AddMonths(-ageInMonths),
        };

        var earlier = Post(buyer.Owner, 8);
        var oldest = Post(otherBuyer.Owner, 18);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        db.AddRange(earlier, oldest);
        await db.SaveChangesAsync();
        try
        {
            var free = (await sellerClient.GetFromJsonAsync<SellerCustomerInsights>($"{path}?demandMonths=12"))!;
            Assert.True(free.DemandsLocked);
            Assert.Equal(1, free.Summary.OpenDemands);
            Assert.Empty(free.Demands);

            (await sellerClient.PostAsJsonAsync("/api/v1/membership/demo", new { confirmDemo = true }))
                .EnsureSuccessStatusCode();
            var halfYear = (await sellerClient.GetFromJsonAsync<SellerCustomerInsights>($"{path}?demandMonths=6"))!;
            Assert.Equal(0, halfYear.Summary.OpenDemands);
            Assert.Empty(halfYear.Demands);
            var year = (await sellerClient.GetFromJsonAsync<SellerCustomerInsights>($"{path}?demandMonths=12"))!;
            Assert.Equal(earlier.Id, Assert.Single(year.Demands).Id);
            var all = (await sellerClient.GetFromJsonAsync<SellerCustomerInsights>(path))!;
            Assert.Equal(new[] { earlier.Id, oldest.Id }, all.Demands.Select(demand => demand.Id));
        }
        finally
        {
            earlier.ClosedAt = now;
            oldest.ClosedAt = now;
            await db.SaveChangesAsync();
        }
    }

    [Fact]
    public async Task Sourcing_BuyerOpensRequest_SellerProposes_BuyerInvitesThroughExistingRfq()
    {
        const string requests = "/api/v1/sourcing/requests";
        const string opportunities = "/api/v1/sourcing/opportunities";
        const string notices = "/api/v1/marketplace/operations/notices";
        var buyer = await Account();
        var outsider = await Account();
        var seller = await Account("Seller");
        var unrelatedSeller = await Account("Seller");
        using var b = buyer.Client;
        using var o = outsider.Client;
        using var s = seller.Client;
        using var x = unrelatedSeller.Client;
        var sellerProfile = (await Profile(s)).Profile;
        await Profile(x, "rice");
        Assert.Equal(HttpStatusCode.Forbidden, (await s.GetAsync(opportunities)).StatusCode);
        (await s.PostAsJsonAsync("/api/v1/membership/demo", new { confirmDemo = true })).EnsureSuccessStatusCode();
        (await x.PostAsJsonAsync("/api/v1/membership/demo", new { confirmDemo = true })).EnsureSuccessStatusCode();

        OpenSourcingRequest RequestInput(Guid? key = null) =>
            new()
            {
                RequestKey = key ?? Guid.NewGuid(),
                CategoryCode = "coffee",
                ProductName = "Robusta coffee",
                Quantity = 5,
                Unit = "tons",
                Market = "Domestic",
                Destination = "Đắk Lắk",
                NeededOn = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(15)),
                Details = "Washed beans, 60 kg bags.",
            };

        var input = RequestInput();
        using var published = await b.PostAsJsonAsync(requests, input);
        published.EnsureSuccessStatusCode();
        var request = (await published.Content.ReadFromJsonAsync<SourcingRequestSummary>())!;
        using var repeated = await b.PostAsJsonAsync(requests, input);
        repeated.EnsureSuccessStatusCode();
        Assert.Equal(request.Id, (await repeated.Content.ReadFromJsonAsync<SourcingRequestSummary>())!.Id);
        Assert.Equal(HttpStatusCode.Conflict, (await b.PostAsJsonAsync(requests, RequestInput())).StatusCode);
        var initialList = (await b.GetFromJsonAsync<BuyerSourcingRequestPage>(requests))!;
        Assert.Equal(request.Id, initialList.OpenRequestId);
        Assert.Equal(0, Assert.Single(initialList.Items).ProposalCount);
        Assert.Equal(HttpStatusCode.NotFound, (await o.GetAsync($"{requests}/{request.Id}")).StatusCode);

        var opportunity = Assert.Single(
            (await s.GetFromJsonAsync<SellerSourcingOpportunityPage>(opportunities))!.Items
        );
        Assert.Equal(request.Id, opportunity.Request.Id);
        Assert.False(opportunity.ProposalSent);
        Assert.Empty((await x.GetFromJsonAsync<SellerSourcingOpportunityPage>(opportunities))!.Items);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (
                await x.PostAsJsonAsync(
                    $"{opportunities}/{request.Id}/proposals",
                    new SourcingProposalRequest("Wrong category")
                )
            ).StatusCode
        );
        var sellerNotice = Assert.Single(
            (await s.GetFromJsonAsync<MarketplaceNoticeResponse[]>(notices))!,
            n => n.SourcingRequestId == request.Id
        );
        Assert.False(sellerNotice.IsBuyer);
        Assert.DoesNotContain(
            (await x.GetFromJsonAsync<MarketplaceNoticeResponse[]>(notices))!,
            n => n.SourcingRequestId == request.Id
        );
        var proposalPayload = new SourcingProposalRequest("We can supply 5 tons.");
        using var proposed = await s.PostAsJsonAsync($"{opportunities}/{request.Id}/proposals", proposalPayload);
        proposed.EnsureSuccessStatusCode();
        var proposalId = await proposed.Content.ReadFromJsonAsync<Guid>();
        using var replay = await s.PostAsJsonAsync($"{opportunities}/{request.Id}/proposals", proposalPayload);
        replay.EnsureSuccessStatusCode();
        Assert.Equal(proposalId, await replay.Content.ReadFromJsonAsync<Guid>());
        Assert.True(
            Assert.Single((await s.GetFromJsonAsync<SellerSourcingOpportunityPage>(opportunities))!.Items).ProposalSent
        );
        Assert.Equal(
            1,
            Assert.Single((await b.GetFromJsonAsync<BuyerSourcingRequestPage>(requests))!.Items).ProposalCount
        );
        Assert.Empty((await o.GetFromJsonAsync<BuyerSourcingRequestPage>(requests))!.Items);

        var proposal = Assert.Single(
            (await b.GetFromJsonAsync<BuyerSourcingRequestDetail>($"{requests}/{request.Id}"))!.Proposals
        );
        Assert.Equal(proposalId, proposal.Id);
        Assert.Equal(sellerProfile.Id, proposal.SellerProfileId);
        Assert.Null(proposal.RfqId);
        var buyerNotice = Assert.Single(
            (await b.GetFromJsonAsync<MarketplaceNoticeResponse[]>(notices))!,
            n => n.SourcingRequestId == request.Id
        );
        Assert.True(buyerNotice.IsBuyer);

        var invite = $"{requests}/{request.Id}/proposals/{proposalId}/rfq";
        Assert.Equal(HttpStatusCode.NotFound, (await o.PostAsync(invite, null)).StatusCode);
        using var drafted = await b.PostAsync(invite, null);
        drafted.EnsureSuccessStatusCode();
        var rfq = (await drafted.Content.ReadFromJsonAsync<SourcingInvitation>())!.RfqId;
        using var sameDraft = await b.PostAsync(invite, null);
        sameDraft.EnsureSuccessStatusCode();
        Assert.Equal(rfq, (await sameDraft.Content.ReadFromJsonAsync<SourcingInvitation>())!.RfqId);
        var draft = (await b.GetFromJsonAsync<RfqResponse>($"/api/v1/rfqs/{rfq}"))!;
        Assert.Equal("Draft", draft.Status);
        Assert.Equal(5, Assert.Single(draft.Items).Quantity);
        Assert.Equal(input.Destination, draft.Terms!.Destination);
        Assert.Equal(HttpStatusCode.NotFound, (await s.GetAsync($"/api/v1/rfqs/{rfq}")).StatusCode);
        using var sent = await b.PostAsJsonAsync(
            $"/api/v1/rfqs/{rfq}/actions",
            new RfqActionRequest
            {
                RequestKey = Guid.NewGuid(),
                ExpectedVersion = draft.Version,
                Action = "Submit",
                Message = "Ready to quote",
            }
        );
        sent.EnsureSuccessStatusCode();
        Assert.Equal("Open", (await s.GetFromJsonAsync<RfqResponse>($"/api/v1/rfqs/{rfq}"))!.Status);
        Assert.Equal(
            "Open",
            Assert
                .Single((await b.GetFromJsonAsync<BuyerSourcingRequestDetail>($"{requests}/{request.Id}"))!.Proposals)
                .RfqStatus
        );

        (await b.PostAsync($"{requests}/{request.Id}/close", null)).EnsureSuccessStatusCode();
        Assert.DoesNotContain(
            (await s.GetFromJsonAsync<SellerSourcingOpportunityPage>(opportunities))!.Items,
            item => item.Request.Id == request.Id
        );
        (await b.PostAsJsonAsync(requests, RequestInput())).EnsureSuccessStatusCode();
        var history = (await b.GetFromJsonAsync<BuyerSourcingRequestPage>(requests))!.Items;
        Assert.Equal(1, Assert.Single(history, item => item.Id == request.Id).ProposalCount);
        Assert.Equal(0, Assert.Single(history, item => item.Id != request.Id).ProposalCount);
    }

    [Fact]
    public async Task MemberTools_RequireActiveMembership_AndUseOnlyVisibleTradeDocuments()
    {
        const string buyerPath = "/api/v1/membership/buyer/quotations";
        const string sellerPath = "/api/v1/membership/seller/follow-ups";
        var buyer = await Account();
        var seller = await Account("Seller");
        var otherBuyer = await Account();
        using var b = buyer.Client;
        using var s = seller.Client;
        using var o = otherBuyer.Client;
        var profile = (await Profile(s)).Profile;

        Assert.Equal(HttpStatusCode.Forbidden, (await b.GetAsync(buyerPath)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await s.GetAsync(sellerPath)).StatusCode);
        (await b.PostAsJsonAsync("/api/v1/membership/demo", new { confirmDemo = true })).EnsureSuccessStatusCode();
        (await s.PostAsJsonAsync("/api/v1/membership/demo", new { confirmDemo = true })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Forbidden, (await s.GetAsync(buyerPath)).StatusCode);

        var first = await Create(b, Request(profile.Id));
        var second = await Create(b, Request(profile.Id));
        var pending = await Create(b, Request(profile.Id));
        var other = await Create(o, Request(profile.Id));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var now = DateTimeOffset.UtcNow;

        SalesDocument Quotation(RfqResponse rfq, Guid recipient, string state = "Published", int revision = 1)
        {
            var id = Guid.NewGuid();
            return new SalesDocument
            {
                Id = id,
                RootId = id,
                RfqId = rfq.Id,
                SellerProfileId = profile.Id,
                OrganizationId = seller.Owner,
                BuyerId = recipient,
                SellerName = profile.DisplayName,
                Number = id.ToString("N"),
                State = state,
                Revision = revision,
                ValidUntil = now.AddDays(2),
                CreatedAt = now,
                UpdatedAt = now,
                Lines =
                [
                    new()
                    {
                        Name = "Coffee",
                        Unit = "kg",
                        Quantity = 5,
                        UnitPrice = 42,
                    },
                ],
            };
        }

        var q1 = Quotation(first, buyer.Owner);
        var q2 = Quotation(second, buyer.Owner);
        var draft = Quotation(first, buyer.Owner, "Draft", 2);
        draft.RootId = q1.RootId;
        var foreign = Quotation(other, otherBuyer.Owner);
        db.AddRange(q1, q2, draft, foreign);
        await db.SaveChangesAsync();

        var candidates = (await b.GetFromJsonAsync<MemberQuotationPage>($"{buyerPath}?search=Coffee"))!;
        Assert.Equal(2, candidates.Items.Count);
        Assert.Contains(candidates.Items, x => x.Id == q1.Id && x.RequestSubject == first.Subject);
        Assert.Contains(candidates.Items, x => x.Id == q2.Id);
        var compared = await b.PostAsJsonAsync($"{buyerPath}/compare", new MemberQuotationSelection([q2.Id, q1.Id]));
        compared.EnsureSuccessStatusCode();
        var comparison = (await compared.Content.ReadFromJsonAsync<MemberQuotationComparison[]>())!;
        Assert.Equal(new[] { q2.Id, q1.Id }, comparison.Select(x => x.Quotation.Id));
        Assert.Equal(42, Assert.Single(comparison[0].Quotation.Lines).UnitPrice);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (
                await b.PostAsJsonAsync($"{buyerPath}/compare", new MemberQuotationSelection([q1.Id, foreign.Id]))
            ).StatusCode
        );

        var followUps = (await s.GetFromJsonAsync<MemberSellerFollowUps>(sellerPath))!;
        Assert.Equal(pending.Id, Assert.Single(followUps.Requests).Id);
        Assert.Equal(3, followUps.Quotations.Count);

        await db
            .MemberAccounts.Where(x => x.OwnerId == buyer.Owner)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.MemberUntil, now.AddMinutes(-1)));
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await b.PostAsJsonAsync($"{buyerPath}/compare", new MemberQuotationSelection([q1.Id, q2.Id]))).StatusCode
        );
    }

    [Fact]
    public async Task RfqFilters_ApplyBeforePagination_AndPreserveOwnership()
    {
        var buyer = await Account();
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var other = await Account();
        using var o = other.Client;
        var profile = await Profile(s);
        // Seed read-model fixtures across multiple pages without consuming submission quota.
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            for (var i = 0; i < 17; i++)
                db.Rfqs.Add(
                    new VYGO.Api.Features.Trade.Models.Rfq
                    {
                        BuyerId = i == 16 ? other.Owner : buyer.Owner,
                        SellerProfileId = profile.Profile.Id,
                        RequestKey = Guid.NewGuid(),
                        RequestFingerprint = new string('A', 64),
                        BuyerName = "Buyer filter fixture",
                        SellerName = "Supplier filter fixture",
                        Subject = "Filter fixture",
                        Message = "Read-model fixture for list filtering",
                        Kind = i < 14 || i == 16 ? "Sample" : "Quotation",
                        Status = i == 15 ? "Cancelled" : "Responded",
                        CreatedAt = DateTimeOffset.UtcNow,
                        UpdatedAt = DateTimeOffset.UtcNow.AddSeconds(i),
                    }
                );
            await db.SaveChangesAsync();
        }
        var first = (await b.GetFromJsonAsync<RfqPage>("/api/v1/rfqs?kind=Sample&status=Responded"))!;
        Assert.Equal(14, first.TotalCount);
        Assert.Equal(2, first.TotalPages);
        Assert.Equal(12, first.Items.Count);
        Assert.All(
            first.Items,
            item =>
            {
                Assert.Equal("Sample", item.Kind);
                Assert.Equal("Responded", item.Status);
                Assert.True(item.IsBuyer);
            }
        );
        var second = (await b.GetFromJsonAsync<RfqPage>("/api/v1/rfqs?kind=Sample&status=Responded&page=2"))!;
        Assert.Equal(2, second.Items.Count);
        Assert.DoesNotContain(second.Items, item => first.Items.Any(previous => previous.Id == item.Id));
        var cancelled = (await b.GetFromJsonAsync<RfqPage>("/api/v1/rfqs?kind=Quotation&status=Cancelled"))!;
        Assert.Single(cancelled.Items);
        Assert.Equal(1, cancelled.TotalCount);
        Assert.Equal(1, (await o.GetFromJsonAsync<RfqPage>("/api/v1/rfqs?kind=Sample"))!.TotalCount);
        Assert.Equal(15, (await s.GetFromJsonAsync<RfqPage>("/api/v1/rfqs?kind=Sample"))!.TotalCount);
        Assert.Equal(HttpStatusCode.BadRequest, (await b.GetAsync("/api/v1/rfqs?kind=Unknown")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await b.GetAsync("/api/v1/rfqs?status=Unknown")).StatusCode);
    }

    [Fact]
    public async Task RfqLifecycle_EnforcesOwnership_Version_State_AndIdempotency()
    {
        var buyer = await Account();
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var profile = await Profile(s);
        var outsider = await Account();
        using var other = outsider.Client;
        using var guest = factory.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync("/api/v1/rfqs")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await s.PostAsJsonAsync("/api/v1/rfqs", Request(profile.Profile.Id))).StatusCode
        );
        var body = Request(profile.Profile.Id);
        var first = await Create(b, body);
        var retry = await Create(b, body);
        Assert.Equal(first.Id, retry.Id);
        Assert.Single(retry.Events);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (
                await b.PostAsJsonAsync(
                    "/api/v1/rfqs",
                    Request(profile.Profile.Id, body.RequestKey, "A different message with reused key")
                )
            ).StatusCode
        );
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/v1/rfqs/{first.Id}")).StatusCode);
        Assert.Empty((await other.GetFromJsonAsync<RfqPage>("/api/v1/rfqs"))!.Items);
        var endpoint = $"/api/v1/rfqs/{first.Id}/actions";
        object Action(string action, string? version = null) =>
            new
            {
                action,
                expectedVersion = version ?? first.Version,
                message = "Availability and terms confirmed for discussion",
            };
        Assert.Equal(HttpStatusCode.NotFound, (await other.PostAsJsonAsync(endpoint, Action("Cancel"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await b.PostAsJsonAsync(endpoint, Action("Respond"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await s.PostAsJsonAsync(endpoint, Action("Cancel"))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await s.PostAsJsonAsync(endpoint, Action("Close"))).StatusCode);
        var responded = (
            await (await s.PostAsJsonAsync(endpoint, Action("Respond"))).Content.ReadFromJsonAsync<RfqResponse>()
        )!;
        Assert.Equal("Open", responded.Status);
        Assert.False(responded.IsBuyer);
        Assert.Equal(2, responded.Events.Count);
        Assert.Equal(HttpStatusCode.Conflict, (await b.PostAsJsonAsync(endpoint, Action("Cancel"))).StatusCode);
        var closed = (
            await (
                await b.PostAsJsonAsync(endpoint, Action("Close", responded.Version))
            ).Content.ReadFromJsonAsync<RfqResponse>()
        )!;
        Assert.Equal("Closed", closed.Status);
        Assert.Equal(3, closed.Events.Count);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await s.PostAsJsonAsync(endpoint, Action("Respond", closed.Version))).StatusCode
        );
        Assert.Single((await s.GetFromJsonAsync<RfqPage>("/api/v1/rfqs"))!.Items);
    }

    [Fact]
    public async Task FreeQuota_BlocksAtLimit_DemoActivationIsExplicitAndIdempotent_AndExpiryRestoresFree()
    {
        var buyer = await Account();
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var p = await Profile(s);
        var free = (await b.GetFromJsonAsync<MembershipResponse>("/api/v1/membership"))!;
        Assert.Equal("Free", free.Plan);
        Assert.Equal(5, free.MatchingLimit);
        for (var i = 0; i < free.RfqLimit; i++)
            await Create(b, Request(p.Profile.Id));
        var pending = Request(p.Profile.Id);
        var blocked = await b.PostAsJsonAsync("/api/v1/rfqs", pending);
        Assert.Equal(HttpStatusCode.Conflict, blocked.StatusCode);
        Assert.Equal(
            "RFQ_LIMIT_REACHED",
            (await blocked.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await b.PostAsJsonAsync("/api/v1/membership/demo", new { confirmDemo = false })).StatusCode
        );
        var active = (
            await (
                await b.PostAsJsonAsync("/api/v1/membership/demo", new { confirmDemo = true })
            ).Content.ReadFromJsonAsync<MembershipResponse>()
        )!;
        var repeat = (
            await (
                await b.PostAsJsonAsync("/api/v1/membership/demo", new { confirmDemo = true })
            ).Content.ReadFromJsonAsync<MembershipResponse>()
        )!;
        Assert.True(active.Demo);
        Assert.Equal(20, active.MatchingLimit);
        Assert.True(active.RfqLimit > free.RfqLimit);
        Assert.Equal(active.ValidUntil, repeat.ValidUntil);
        await Create(b, pending);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(
            1,
            await db.MembershipEvents.CountAsync(x => x.OwnerId == buyer.Owner && x.Action == "DemoActivated")
        );
        Assert.True(await db.MembershipEvents.AnyAsync(x => x.OwnerId == buyer.Owner && x.Action == "RfqLimitReached"));
        await db
            .MemberAccounts.Where(x => x.OwnerId == buyer.Owner)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.MemberUntil, DateTimeOffset.UtcNow.AddDays(-1)));
        Assert.Equal("Free", (await b.GetFromJsonAsync<MembershipResponse>("/api/v1/membership"))!.Plan);
        Assert.Equal(
            0,
            (await s.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!.Profile.TrustLevel
        );
    }

    [Fact]
    public async Task RfqRejectsIncompleteBuyer_HiddenSeller_AndForeignProduct()
    {
        var buyer = await Account(onboard: false);
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var p = await Profile(s);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await b.PostAsJsonAsync("/api/v1/rfqs", Request(p.Profile.Id))).StatusCode
        );
        var validBuyer = await Account();
        using var valid = validBuyer.Client;
        var invalid = Request(p.Profile.Id);
        invalid.Items[0] = new()
        {
            Name = "Foreign product",
            Quantity = 1,
            Unit = "kg",
            ProductId = Guid.NewGuid(),
        };
        Assert.Equal(HttpStatusCode.NotFound, (await valid.PostAsJsonAsync("/api/v1/rfqs", invalid)).StatusCode);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        await db
            .SellerProfiles.Where(x => x.Id == p.Profile.Id)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.Status, SellerProfileStatus.Draft));
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await valid.PostAsJsonAsync("/api/v1/rfqs", Request(p.Profile.Id))).StatusCode
        );
    }

    [Fact]
    public async Task Matching_UsesEverySelectedCategory_AndExplainsActualMatches()
    {
        var buyer = await Account(onboard: false);
        using var b = buyer.Client;
        var completed = await b.PostAsJsonAsync(
            "/api/v1/onboarding/Buyer/complete",
            new
            {
                confirmed = true,
                draft = new
                {
                    profile = new
                    {
                        companyName = "Multi category buyer",
                        contactName = "Trade Buyer",
                        country = "FR",
                        contactEmail = "buyer@trade.test",
                        category = "cashew",
                        categories = new[] { "cashew", "pepper" },
                        quantity = "5",
                        unit = "tons",
                        frequency = "monthly",
                        verificationLevel = "0",
                    },
                },
            }
        );
        Assert.Equal(HttpStatusCode.OK, completed.StatusCode);
        var sellerA = await Account("Seller");
        using var a = sellerA.Client;
        var cashew = await Profile(a, "cashew");
        var sellerB = await Account("Seller");
        using var s = sellerB.Client;
        var pepper = await Profile(s, "pepper");
        var sellerC = await Account("Seller");
        using var c = sellerC.Client;
        var fruit = await Profile(c, "fruit");
        var result = (await b.GetFromJsonAsync<MatchingResponse>("/api/v1/matching"))!;
        Assert.Equal(new[] { "cashew", "pepper" }, result.Categories);
        Assert.Contains(
            result.Items.Single(item => item.SellerId == cashew.Profile.Id).Reasons,
            reason => reason.Code == "Category" && reason.Value == "cashew"
        );
        var pepperReasons = result.Items.Single(item => item.SellerId == pepper.Profile.Id).Reasons;
        Assert.Contains(pepperReasons, reason => reason.Code == "Category" && reason.Value == "pepper");
        Assert.DoesNotContain(pepperReasons, reason => reason.Code == "Category" && reason.Value == "cashew");
        Assert.DoesNotContain(result.Items, item => item.SellerId == fruit.Profile.Id);
    }

    [Fact]
    public async Task MatchingRanksScopeThenTrust_ExplainsUnknowns_AndMemberAddsDetailsWithoutChangingTrust()
    {
        const string avatar =
            "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAFElEQVR4nGMUybNhwAaYsIrSSQIAccoAytwzRwEAAAAASUVORK5CYII=";
        var buyer = await Account();
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var p = await Profile(s);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            // Existing cases from other tests must not affect the ordering assertion.
            await db
                .SellerProfiles.Where(x => x.Id == p.Profile.Id)
                .ExecuteUpdateAsync(set =>
                    set.SetProperty(x => x.TrustLevel, 3)
                        .SetProperty(x => x.VerifiedAt, DateTimeOffset.UtcNow)
                        .SetProperty(x => x.AvatarDataUrl, avatar)
                );
        }
        var free = (await b.GetFromJsonAsync<MatchingResponse>("/api/v1/matching"))!;
        Assert.False(free.Advanced);
        Assert.True(free.Items.Count <= 5);
        var target = Assert.Single(free.Items, item => item.SellerId == p.Profile.Id);
        Assert.DoesNotContain(
            free.Items.TakeWhile(item => item.SellerId != p.Profile.Id),
            item => item.TrustLevel < 3 && item.L3Match == "None"
        );
        Assert.Equal(avatar, target.AvatarDataUrl);
        Assert.Contains(target.Reasons, x => x.Code == "Category");
        Assert.Contains("QuantityNotConfirmed", target.Warnings);
        Assert.Contains("RequestedCertificatesNeedScopeReview", target.Warnings);
        await b.PostAsJsonAsync("/api/v1/membership/demo", new { confirmDemo = true });
        var premium = (await b.GetFromJsonAsync<MatchingResponse>("/api/v1/matching"))!;
        Assert.True(premium.Advanced);
        Assert.Equal(20, premium.Limit);
        Assert.Equal(avatar, premium.Items.Single(x => x.SellerId == p.Profile.Id).AvatarDataUrl);
        Assert.Contains(
            premium.Items.Single(x => x.SellerId == p.Profile.Id).Reasons,
            x => x.Code == "Market" && !x.Reviewed
        );
        Assert.Equal(
            3,
            (await s.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!.Profile.TrustLevel
        );
        Assert.Equal(HttpStatusCode.Forbidden, (await s.GetAsync("/api/v1/matching")).StatusCode);
    }

    [Fact]
    public async Task DecisionsCannotBeEditedOrDeleted_AndCaseChangesHaveDatabaseHistory()
    {
        var seller = await Account("Seller");
        using var s = seller.Client;
        var p = await Profile(s);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var c = new VYGO.Api.Features.Onboarding.Models.VerificationCase
        {
            OwnerId = seller.Owner,
            SellerProfileId = p.Profile.Id,
            CreatedAt = DateTimeOffset.UtcNow,
            RequestedLevel = 1,
            Status = "Approved",
        };
        db.VerificationCases.Add(c);
        db.VerificationDecisions.Add(
            new()
            {
                Case = c,
                Action = "Approve",
                Reason = "Original immutable decision",
                CreatedAt = DateTimeOffset.UtcNow,
            }
        );
        await db.SaveChangesAsync();
        // Distinct server timestamps prevent a zero-duration temporal version on fast hosts.
        var insertedAt = await db
            .VerificationCases.Where(x => x.Id == c.Id)
            .Select(x => EF.Property<DateTime>(x, "PeriodStart"))
            .SingleAsync();
        for (var attempt = 0; attempt < 100; attempt++)
        {
            if (
                await db.Database.SqlQueryRaw<DateTime>("SELECT SYSUTCDATETIME() AS [Value]").SingleAsync() > insertedAt
            )
                break;
            await Task.Delay(1);
        }
        await db
            .VerificationCases.Where(x => x.Id == c.Id)
            .ExecuteUpdateAsync(set => set.SetProperty(x => x.Status, "Revoked"));
        Assert.True(await db.VerificationCases.TemporalAll().CountAsync(x => x.Id == c.Id) >= 2);
        var edit = await Assert.ThrowsAsync<SqlException>(() =>
            db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE VerificationDecisions SET Reason = 'tampered' WHERE CaseId = {c.Id}"
            )
        );
        Assert.Equal(51000, edit.Number);
        var delete = await Assert.ThrowsAsync<SqlException>(() =>
            db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM VerificationDecisions WHERE CaseId = {c.Id}")
        );
        Assert.Equal(51000, delete.Number);
    }

    [Fact]
    public async Task ConcurrentRfqSendsCannotExceedFreeQuota()
    {
        var buyer = await Account();
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var p = await Profile(s);
        // Ensure the shared quota row exists, then race sends for the remaining allowance.
        await Create(b, Request(p.Profile.Id));
        var sends = await Task.WhenAll(
            Enumerable.Range(0, 4).Select(_ => b.PostAsJsonAsync("/api/v1/rfqs", Request(p.Profile.Id)))
        );
        Assert.All(
            sends,
            response => Assert.Contains(response.StatusCode, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict })
        );
        var membership = (await b.GetFromJsonAsync<MembershipResponse>("/api/v1/membership"))!;
        Assert.True(membership.RfqUsed <= membership.RfqLimit);
        Assert.Equal(membership.RfqUsed, (await b.GetFromJsonAsync<RfqPage>("/api/v1/rfqs"))!.TotalCount);
        foreach (var response in sends)
            response.Dispose();
    }

    [Fact]
    public async Task MatchingUsesReviewedCertificateScope_ConvertsKgAndTons_AndExpiresTrust()
    {
        var buyer = await Account();
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var p = await Profile(s);
        var grantId = Guid.NewGuid();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db
                .SellerProfiles.Where(x => x.Id == p.Profile.Id)
                .ExecuteUpdateAsync(set =>
                    set.SetProperty(x => x.TrustLevel, 2)
                        .SetProperty(x => x.VerifiedAt, DateTimeOffset.UtcNow)
                        .SetProperty(x => x.VerificationScope, "ISO 22000: Coffee packing")
                );
            db.Products.Add(
                new()
                {
                    SellerProfileId = p.Profile.Id,
                    NameVi = "Coffee beans",
                    DescriptionVi = "Coffee packing capacity declared by supplier",
                    CategoryCode = "coffee",
                    Unit = "kg",
                    MinQuantity = 1000,
                    MonthlyCapacity = 10000,
                    Status = VYGO.Api.Features.Catalog.Models.ProductStatus.Published,
                    CreatedAt = DateTimeOffset.UtcNow,
                    UpdatedAt = DateTimeOffset.UtcNow,
                }
            );
            db.VerificationCases.Add(
                new()
                {
                    Id = grantId,
                    OwnerId = seller.Owner,
                    SellerProfileId = p.Profile.Id,
                    RequestedLevel = 2,
                    Status = "Approved",
                    CreatedAt = DateTimeOffset.UtcNow,
                    ValidUntil = DateTimeOffset.UtcNow.AddMonths(1),
                    SnapshotJson =
                        "{\"certificates\":[{\"id\":\"cert\",\"name\":\"ISO 22000\",\"scope\":\"ALL PRODUCTS WORLDWIDE\"}]}",
                    CertificateReviewsJson =
                        "[{\"CertificateId\":\"cert\",\"Outcome\":\"Verified\",\"Scope\":\"Coffee packing\"}]",
                }
            );
            db.VerificationCases.Add(
                new()
                {
                    OwnerId = seller.Owner,
                    SellerProfileId = p.Profile.Id,
                    RequestedLevel = 1,
                    Status = "Approved",
                    CreatedAt = DateTimeOffset.UtcNow,
                }
            );
            await db.SaveChangesAsync();
        }
        await b.PostAsJsonAsync("/api/v1/membership/demo", new { confirmDemo = true });
        var result = (await b.GetFromJsonAsync<MatchingResponse>("/api/v1/matching"))!;
        var match = result.Items.Single(x => x.SellerId == p.Profile.Id);
        Assert.Contains(match.Reasons, r => r.Code == "Quantity");
        Assert.Contains(
            match.Reasons,
            r => r.Code == "CertificateReviewed" && r.Value == "ISO 22000: Coffee packing" && r.Reviewed
        );
        Assert.DoesNotContain(match.Reasons, r => r.Value.Contains("WORLDWIDE"));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db
                .VerificationCases.Where(x => x.Id == grantId)
                .ExecuteUpdateAsync(set => set.SetProperty(x => x.ValidUntil, DateTimeOffset.UtcNow.AddMinutes(-1)));
        }
        var expired = (await b.GetFromJsonAsync<MatchingResponse>("/api/v1/matching"))!.Items.Single(x =>
            x.SellerId == p.Profile.Id
        );
        Assert.Equal(1, expired.TrustLevel);
        Assert.DoesNotContain(expired.Reasons, r => r.Code == "CertificateReviewed");
    }
}
