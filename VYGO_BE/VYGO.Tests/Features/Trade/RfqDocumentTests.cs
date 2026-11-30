using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

[Collection("Authentication")]
public sealed class RfqDocumentTests(AuthApiFactory factory)
{
    private async Task<(HttpClient Client, Guid Id)> Account(string role)
    {
        var c = factory.NewClient();
        var csrf = await c.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        c.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        var response = await c.PostAsJsonAsync(
            "/api/v1/auth/register",
            new
            {
                displayName = "RFQ Staff",
                companyName = "RFQ Company",
                email = $"{Guid.NewGuid():N}@rfq.test",
                password = "Vygo_Test!2026",
                role,
            }
        );
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
        if (role == "Buyer")
        {
            var done = await c.PostAsJsonAsync(
                "/api/v1/onboarding/Buyer/complete",
                new
                {
                    confirmed = true,
                    draft = new
                    {
                        profile = new
                        {
                            companyName = "RFQ Company",
                            country = "VN",
                            contactName = "RFQ Buyer",
                            contactEmail = "buyer@rfq.test",
                            category = "coffee",
                            quantity = "5",
                            unit = "tons",
                            frequency = "monthly",
                            verificationLevel = "0",
                        },
                    },
                }
            );
            Assert.Equal(HttpStatusCode.OK, done.StatusCode);
        }
        return (c, auth.User.Id);
    }

    private async Task<Guid> Seller(HttpClient c)
    {
        var response = await c.PostAsJsonAsync(
            "/api/v1/seller/profile",
            new SaveSellerProfileRequest
            {
                DisplayName = "RFQ Seller",
                Province = "Đắk Lắk",
                SellerType = "Company",
                DescriptionVi = "Nhà cung cấp kiểm tra quy trình chứng từ yêu cầu.",
                Categories = ["coffee"],
                Markets = ["VN"],
                IsPublished = true,
            }
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<SellerProfileResponse>())!.Profile.Id;
    }

    private static SaveRfqDraftRequest Input(
        Guid seller,
        string version = "",
        decimal quantity = 3,
        bool amend = false,
        string deliveryMethod = ""
    ) =>
        new()
        {
            SellerId = seller,
            ExpectedVersion = version,
            RequestKey = Guid.NewGuid(),
            Subject = "Coffee requirement",
            Message = "Please provide your commercial quotation for these goods.",
            PublishRevision = amend,
            Items =
            [
                new()
                {
                    Name = "Coffee",
                    Unit = "tons",
                    Quantity = quantity,
                    Specifications = "Grade A",
                },
            ],
            Terms = new()
            {
                DeliveryMethod = deliveryMethod,
                Market = "International",
                Destination = "Hamburg",
                Currency = "USD",
                ResponseDeadline = DateTimeOffset.UtcNow.AddDays(3),
                Incoterm = "FCA",
                IncotermPlace = "Seller warehouse",
                PaymentTerms = "Supplier proposal",
            },
        };

    private static async Task<RfqResponse> Read(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<RfqResponse>())!;
    }

    private static object Action(RfqResponse r, string action, Guid? key = null) =>
        new
        {
            requestKey = key ?? Guid.NewGuid(),
            expectedVersion = r.Version,
            action,
            message = "Reviewed request document and confirmed action.",
        };

    private async Task<T> Sales<T>(Func<ISalesService, Task<T>> task)
    {
        using var scope = factory.Services.CreateScope();
        return await task(scope.ServiceProvider.GetRequiredService<ISalesService>());
    }

    [Fact]
    public async Task BuyerName_UsesBusinessProfile_IncludingPublishedDetailsAndLists_WithoutRewritingStoredNames()
    {
        var buyer = await Account("Buyer");
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var sid = await Seller(s);
        async Task Rename(string companyName)
        {
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var record = await db.OnboardingRecords.SingleAsync(x => x.OwnerId == buyer.Id && x.Role == "Buyer");
            var json = System.Text.Json.Nodes.JsonNode.Parse(record.DraftJson)!;
            json["profile"]!["companyName"] = companyName;
            record.DraftJson = json.ToJsonString();
            await db.SaveChangesAsync();
            Assert.Equal("RFQ Company", (await db.Users.SingleAsync(x => x.Id == buyer.Id)).CompanyName);
        }
        const string legalName = "CÔNG TY TNHH NÔNG SẢN VIỆT";
        await Rename(legalName);
        var draft = await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", Input(sid)));
        Assert.Equal(legalName, draft.BuyerName);
        await Rename(legalName + " A");
        draft = await Read(await b.PutAsJsonAsync($"/api/v1/rfqs/{draft.Id}/draft", Input(sid, draft.Version)));
        Assert.Equal(legalName + " A", draft.BuyerName);
        await Rename(legalName + " B");
        var published = await Read(
            await b.PostAsJsonAsync($"/api/v1/rfqs/{draft.Id}/actions", Action(draft, "Submit"))
        );
        Assert.Equal(legalName + " B", published.BuyerName);
        await Rename(legalName);
        Assert.Equal(legalName, (await s.GetFromJsonAsync<RfqResponse>($"/api/v1/rfqs/{published.Id}"))!.BuyerName);
        Assert.Equal(legalName, (await b.GetFromJsonAsync<RfqResponse>($"/api/v1/rfqs/{published.Id}"))!.BuyerName);
        Assert.Equal(legalName, Assert.Single((await b.GetFromJsonAsync<RfqPage>("/api/v1/rfqs"))!.Items).BuyerName);
        Assert.Equal(legalName, Assert.Single((await s.GetFromJsonAsync<RfqPage>("/api/v1/rfqs"))!.Items).BuyerName);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            Assert.Equal(published.BuyerName, (await db.Rfqs.SingleAsync(x => x.Id == published.Id)).BuyerName);
        }
        var direct = await Read(
            await b.PostAsJsonAsync(
                "/api/v1/rfqs",
                new CreateRfqRequest
                {
                    SellerId = sid,
                    RequestKey = Guid.NewGuid(),
                    Subject = "New request",
                    Message = "Please quote these goods.",
                    Items =
                    [
                        new()
                        {
                            Name = "Coffee",
                            Quantity = 3,
                            Unit = "tons",
                            Specifications = "Grade A",
                        },
                    ],
                    Terms = Input(sid).Terms,
                }
            )
        );
        Assert.Equal(legalName, direct.BuyerName);
    }

    [Fact]
    public async Task RequestedDeliveryMethod_PersistsInDraft_Submission_AndSeparateRevisionSnapshots()
    {
        var buyer = await Account("Buyer");
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var sid = await Seller(s);
        var draft = await Read(
            await b.PostAsJsonAsync("/api/v1/rfqs/drafts", Input(sid, deliveryMethod: "Sea freight"))
        );
        Assert.Equal("Sea freight", draft.Terms!.DeliveryMethod);
        var open = await Read(await b.PostAsJsonAsync($"/api/v1/rfqs/{draft.Id}/actions", Action(draft, "Submit")));
        Assert.Equal("Sea freight", Assert.Single(open.Versions!).Terms!.DeliveryMethod);
        var amend = await Read(
            await b.PutAsJsonAsync(
                $"/api/v1/rfqs/{draft.Id}/draft",
                Input(sid, open.Version, amend: true, deliveryMethod: "Buyer pickup")
            )
        );
        Assert.Equal("Buyer pickup", amend.Terms!.DeliveryMethod);
        Assert.Equal("Sea freight", amend.Versions![0].Terms!.DeliveryMethod);
        Assert.Equal("Buyer pickup", amend.Versions[1].Terms!.DeliveryMethod);
        Assert.Equal(
            "Buyer pickup",
            (await s.GetFromJsonAsync<RfqResponse>($"/api/v1/rfqs/{draft.Id}"))!.Terms!.DeliveryMethod
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await b.PostAsJsonAsync("/api/v1/rfqs/drafts", Input(sid, deliveryMethod: new string('x', 201)))
            ).StatusCode
        );
    }

    [Fact]
    public async Task Notifications_RfqLifecycle_IsDeliveredToCounterparty_AndHttpActionsAreOwned()
    {
        var buyer = await Account("Buyer");
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var sid = await Seller(s);
        const string notices = "/api/v1/marketplace/operations/notices";
        var draft = await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", Input(sid)));
        Assert.Empty((await s.GetFromJsonAsync<MarketplaceNoticeResponse[]>(notices))!);
        var submit = Action(draft, "Submit");
        var open = await Read(await b.PostAsJsonAsync($"/api/v1/rfqs/{draft.Id}/actions", submit));
        await Read(await b.PostAsJsonAsync($"/api/v1/rfqs/{draft.Id}/actions", submit));
        var notice = Assert.Single((await s.GetFromJsonAsync<MarketplaceNoticeResponse[]>(notices))!);
        Assert.Equal(open.Id, notice.RfqId);
        Assert.False(notice.IsBuyer);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await b.PostAsJsonAsync($"{notices}/{notice.Id}/read", new { })).StatusCode
        );
        Assert.Equal(HttpStatusCode.NotFound, (await b.DeleteAsync($"{notices}/{notice.Id}")).StatusCode);
        var response = await s.PostAsJsonAsync($"{notices}/{notice.Id}/read", new { });
        Assert.NotNull(
            Assert.Single((await response.Content.ReadFromJsonAsync<MarketplaceNoticeResponse[]>())!).ReadAt
        );
        open = await Read(await s.PostAsJsonAsync($"/api/v1/rfqs/{open.Id}/actions", Action(open, "Message")));
        var reply = Assert.Single((await b.GetFromJsonAsync<MarketplaceNoticeResponse[]>(notices))!);
        Assert.True(reply.IsBuyer);
        Assert.Contains("Message", reply.Title);
        open = await Read(await b.PostAsJsonAsync($"/api/v1/rfqs/{open.Id}/actions", Action(open, "Cancel")));
        Assert.Contains(
            (await s.GetFromJsonAsync<MarketplaceNoticeResponse[]>(notices))!,
            n => n.Title.Contains("Cancel")
        );
        var readAll = await s.PostAsJsonAsync($"{notices}/read-all", new { });
        Assert.All(
            (await readAll.Content.ReadFromJsonAsync<MarketplaceNoticeResponse[]>())!,
            n => Assert.NotNull(n.ReadAt)
        );
        var deleted = await s.DeleteAsync($"{notices}/{notice.Id}");
        Assert.Equal(HttpStatusCode.OK, deleted.StatusCode);
        Assert.DoesNotContain(
            (await deleted.Content.ReadFromJsonAsync<MarketplaceNoticeResponse[]>())!,
            n => n.Id == notice.Id
        );
    }

    [Fact]
    public async Task DraftsArePrivate_AllowIncompleteFields_AndDoNotConsumeQuotaEvenWhenCancelled()
    {
        var buyer = await Account("Buyer");
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var sid = await Seller(s);
        var initial = new SaveRfqDraftRequest { SellerId = sid, RequestKey = Guid.NewGuid() };
        var draft = await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", initial));
        Assert.Equal("Draft", draft.Status);
        Assert.True(long.Parse(draft.Number) > 0);
        Assert.Equal(draft.Id, (await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", initial))).Id);
        Assert.Empty(draft.Versions);
        Assert.Equal(0, (await b.GetFromJsonAsync<MembershipResponse>("/api/v1/membership"))!.RfqUsed);
        Assert.Equal(HttpStatusCode.NotFound, (await s.GetAsync($"/api/v1/rfqs/{draft.Id}")).StatusCode);
        Assert.Empty((await s.GetFromJsonAsync<RfqPage>("/api/v1/rfqs"))!.Items);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await b.PostAsJsonAsync($"/api/v1/rfqs/{draft.Id}/actions", Action(draft, "Submit"))).StatusCode
        );
        var cancelled = await Read(
            await b.PostAsJsonAsync($"/api/v1/rfqs/{draft.Id}/actions", Action(draft, "Cancel"))
        );
        Assert.Equal("Cancelled", cancelled.Status);
        Assert.Equal(0, (await b.GetFromJsonAsync<MembershipResponse>("/api/v1/membership"))!.RfqUsed);
        Assert.Equal(HttpStatusCode.NotFound, (await s.GetAsync($"/api/v1/rfqs/{draft.Id}")).StatusCode);
        Assert.Empty((await s.GetFromJsonAsync<RfqPage>("/api/v1/rfqs"))!.Items);
    }

    [Fact]
    public async Task ShortNumbersAreGlobal_UniqueAcrossConcurrentBuyers_AndContinueFromTheMaximum()
    {
        var buyer = await Account("Buyer");
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var sid = await Seller(s);
        var otherBuyer = await Account("Buyer");
        using var other = otherBuyer.Client;
        var input = Input(sid);
        var first = await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", input));
        var start = long.Parse(first.Number);
        Assert.Equal(first.Number, (await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", input))).Number);
        var parallel = await Task.WhenAll(
            Enumerable
                .Range(0, 4)
                .Select(async i =>
                    i % 2 == 0
                        ? await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", Input(sid)))
                        : await Read(
                            await other.PostAsJsonAsync(
                                "/api/v1/rfqs",
                                new CreateRfqRequest
                                {
                                    SellerId = sid,
                                    RequestKey = Guid.NewGuid(),
                                    Subject = "Concurrent RFQ",
                                    Message = "Please quote these goods.",
                                    Items =
                                    [
                                        new()
                                        {
                                            Name = "Coffee",
                                            Quantity = 3,
                                            Unit = "tons",
                                            Specifications = "Grade A",
                                        },
                                    ],
                                    Terms = Input(sid).Terms,
                                }
                            )
                        )
                )
        );
        Assert.Equal(
            Enumerable.Range(1, 4).Select(i => start + i),
            parallel.Select(x => long.Parse(x.Number)).OrderBy(x => x)
        );
        var maximum = start + 100;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db
                .Rfqs.Where(x => x.Id == first.Id)
                .ExecuteUpdateAsync(update => update.SetProperty(x => x.Number, maximum.ToString()));
        }
        Assert.Equal(
            (maximum + 1).ToString(),
            (await Read(await other.PostAsJsonAsync("/api/v1/rfqs/drafts", Input(sid)))).Number
        );
    }

    [Fact]
    public async Task ColumnFiltersCombineBeforePagination_AndRespectDocumentOwnership()
    {
        var buyer = await Account("Buyer");
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var sid = await Seller(s);
        var first = await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", Input(sid)));
        for (var i = 0; i < 12; i++)
            await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", Input(sid)));
        var page = (await b.GetFromJsonAsync<RfqPage>("/api/v1/rfqs?kind=Quotation"))!;
        Assert.Equal(13, page.TotalCount);
        Assert.Equal(2, page.TotalPages);
        Assert.DoesNotContain(page.Items, r => r.Id == first.Id);
        var filter =
            $"kind=Quotation&status=Draft&number={Uri.EscapeDataString(first.Number)}&partner=RFQ%20Seller&subject=Coffee&item=Coffee";
        var result = (await b.GetFromJsonAsync<RfqPage>($"/api/v1/rfqs?{filter}"))!;
        Assert.Equal(first.Id, Assert.Single(result.Items).Id);
        Assert.Equal(1, result.TotalCount);
        Assert.Equal(1, result.TotalPages);
        var items = (await b.GetFromJsonAsync<RfqPage>("/api/v1/rfqs?item=off"))!;
        Assert.Equal(13, items.TotalCount);
        Assert.Equal(2, items.TotalPages);
        Assert.Single((await b.GetFromJsonAsync<RfqPage>($"/api/v1/rfqs?{filter}&currency=USD"))!.Items);
        Assert.Empty((await b.GetFromJsonAsync<RfqPage>($"/api/v1/rfqs?{filter}&currency=EUR"))!.Items);
        Assert.Equal(HttpStatusCode.BadRequest, (await b.GetAsync("/api/v1/rfqs?currency=invalid")).StatusCode);
        Assert.Empty((await b.GetFromJsonAsync<RfqPage>("/api/v1/rfqs?item=Grade%20A"))!.Items);
        Assert.Empty((await b.GetFromJsonAsync<RfqPage>("/api/v1/rfqs?item=missing"))!.Items);
        Assert.Empty((await s.GetFromJsonAsync<RfqPage>("/api/v1/rfqs?item=Coffee"))!.Items);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await b.GetAsync($"/api/v1/rfqs?item={new string('x', 201)}")).StatusCode
        );
        Assert.Empty(
            (
                await b.GetFromJsonAsync<RfqPage>($"/api/v1/rfqs?{filter.Replace("subject=Coffee", "subject=missing")}")
            )!.Items
        );
        Assert.Empty(
            (
                await b.GetFromJsonAsync<RfqPage>(
                    $"/api/v1/rfqs?{filter.Replace("partner=RFQ%20Seller", "partner=RFQ%20Company")}"
                )
            )!.Items
        );
        Assert.Empty(
            (await s.GetFromJsonAsync<RfqPage>($"/api/v1/rfqs?number={Uri.EscapeDataString(first.Number)}"))!.Items
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await b.GetAsync($"/api/v1/rfqs?subject={new string('x', 201)}")).StatusCode
        );
        var instant = Uri.EscapeDataString(first.CreatedAt.ToString("O"));
        var after = Uri.EscapeDataString(first.CreatedAt.AddMilliseconds(1).ToString("O"));
        Assert.Single(
            (
                await b.GetFromJsonAsync<RfqPage>($"/api/v1/rfqs?{filter}&createdFrom={instant}&createdBefore={after}")
            )!.Items
        );
        Assert.Empty((await b.GetFromJsonAsync<RfqPage>($"/api/v1/rfqs?{filter}&createdBefore={instant}"))!.Items);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await b.GetAsync($"/api/v1/rfqs?createdFrom={after}&createdBefore={instant}")).StatusCode
        );
    }

    [Fact]
    public async Task SubmissionIsIdempotent_StoresStructuredTerms_AndCannotCompleteADeal()
    {
        var buyer = await Account("Buyer");
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var sid = await Seller(s);
        var draft = await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", Input(sid)));
        var action = Action(draft, "Submit");
        var open = await Read(await b.PostAsJsonAsync($"/api/v1/rfqs/{draft.Id}/actions", action));
        Assert.Equal("Open", open.Status);
        Assert.NotNull(open.SubmittedAt);
        Assert.Single(open.Versions);
        Assert.Equal("Hamburg", open.Terms!.Destination);
        Assert.Equal(
            open.Version,
            (await Read(await b.PostAsJsonAsync($"/api/v1/rfqs/{draft.Id}/actions", action))).Version
        );
        Assert.Equal(1, (await b.GetFromJsonAsync<MembershipResponse>("/api/v1/membership"))!.RfqUsed);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await b.PutAsJsonAsync($"/api/v1/rfqs/{draft.Id}/draft", Input(sid, draft.Version))).StatusCode
        );
        var sellerView = (await s.GetFromJsonAsync<RfqResponse>($"/api/v1/rfqs/{draft.Id}"))!;
        Assert.Contains("CreateQuotation", sellerView.AllowedActions);
        var response = await Read(
            await s.PostAsJsonAsync($"/api/v1/rfqs/{open.Id}/actions", Action(sellerView, "Respond"))
        );
        Assert.Equal("Open", response.Status);
        foreach (var client in new[] { b, s })
            Assert.Equal(
                HttpStatusCode.Gone,
                (
                    await client.PostAsJsonAsync(
                        $"/api/v1/rfqs/{open.Id}/actions",
                        Action(response, "ConfirmFulfillment")
                    )
                ).StatusCode
            );
        var list = (await b.GetFromJsonAsync<RfqPage>($"/api/v1/rfqs?kind=Quotation&search={open.Number}"))!;
        Assert.Single(list.Items);
    }

    [Fact]
    public async Task AmendmentPreservesSnapshots_AndRequiresTheSupplierToReviseTheQuotation()
    {
        var buyer = await Account("Buyer");
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var sid = await Seller(s);
        var draft = await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", Input(sid)));
        var open = await Read(await b.PostAsJsonAsync($"/api/v1/rfqs/{draft.Id}/actions", Action(draft, "Submit")));
        var quote = await Sales(t =>
            t.SaveAsync(
                seller.Id,
                null,
                new SaveSalesRequest
                {
                    RequestKey = Guid.NewGuid(),
                    RfqId = open.Id,
                    Currency = "USD",
                    Market = "International",
                    ExchangeRate = 25000,
                    ExchangeRateDate = DateOnly.FromDateTime(DateTime.UtcNow),
                    ExchangeRateSource = "Contract bank reference",
                    Destination = "Hamburg",
                    PaymentTerms = "On delivery",
                    ValidUntil = DateTimeOffset.UtcNow.AddDays(2),
                    ShipByOn = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(14)),
                    Lines =
                    [
                        new()
                        {
                            Name = "Coffee",
                            Unit = "tons",
                            Quantity = 3,
                            UnitPrice = 1000,
                        },
                    ],
                },
                default
            )
        );
        async Task<SalesDocumentResponse> Act(Guid actor, SalesDocumentResponse d, string action) =>
            action == "Approve" && d.State == "Approved"
                ? d
                : await Sales(t =>
                    t.ActAsync(
                        actor,
                        d.Id,
                        new()
                        {
                            RequestKey = Guid.NewGuid(),
                            ExpectedVersion = d.Version,
                            Action = action,
                            Message = "Reviewed terms",
                        },
                        default
                    )
                );
        quote = await Act(seller.Id, quote, "Submit");
        quote = await Act(seller.Id, quote, "Approve");
        quote = await Act(seller.Id, quote, "Publish");
        var changed = await Read(
            await b.PutAsJsonAsync($"/api/v1/rfqs/{open.Id}/draft", Input(sid, open.Version, 4, true))
        );
        Assert.Equal(2, changed.Revision);
        Assert.Equal(2, changed.Versions.Count);
        Assert.Equal(3, changed.Versions[0].Items[0].Quantity);
        Assert.Equal(4, changed.Items[0].Quantity);
        quote = await Sales(t => t.GetAsync(buyer.Id, quote.Id, default));
        Assert.True(quote.RfqChanged);
        Assert.DoesNotContain("Accept", quote.AllowedActions);
        await Assert.ThrowsAsync<TradeException>(() => Act(buyer.Id, quote, "Accept"));
        quote = await Sales(t => t.GetAsync(seller.Id, quote.Id, default));
        quote = await Act(seller.Id, quote, "Revise");
        Assert.Equal(2, quote.RfqRevision);
        quote = await Act(seller.Id, quote, "Submit");
        quote = await Act(seller.Id, quote, "Approve");
        quote = await Act(seller.Id, quote, "Publish");
        // Closing submissions does not invalidate an already-published, still-valid quotation.
        var closed = await Read(
            await b.PostAsJsonAsync($"/api/v1/rfqs/{changed.Id}/actions", Action(changed, "Close"))
        );
        Assert.Equal("Closed", closed.Status);
        quote = await Act(buyer.Id, quote, "Accept");
        Assert.Equal("Accepted", quote.State);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await b.PutAsJsonAsync($"/api/v1/rfqs/{changed.Id}/draft", Input(sid, closed.Version, 5, true))).StatusCode
        );
    }

    [Fact]
    public async Task ConcurrentSubmissionsRespectQuota_AndRejectedDraftRemainsEditable()
    {
        var buyer = await Account("Buyer");
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var sid = await Seller(s);
        var limit = (await b.GetFromJsonAsync<MembershipResponse>("/api/v1/membership"))!.RfqLimit;
        var drafts = new List<RfqResponse>();
        for (var i = 0; i < limit + 1; i++)
            drafts.Add(await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", Input(sid))));
        var responses = await Task.WhenAll(
            drafts.Select(r => b.PostAsJsonAsync($"/api/v1/rfqs/{r.Id}/actions", Action(r, "Submit")))
        );
        Assert.Equal(limit, responses.Count(r => r.IsSuccessStatusCode));
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);
        Assert.Equal(limit, (await b.GetFromJsonAsync<MembershipResponse>("/api/v1/membership"))!.RfqUsed);
        Assert.Single((await b.GetFromJsonAsync<RfqPage>("/api/v1/rfqs?status=Draft"))!.Items);
    }

    [Fact]
    public async Task AttachmentsFollowDraftVisibility_AndLockAfterSubmission()
    {
        var buyer = await Account("Buyer");
        using var b = buyer.Client;
        var seller = await Account("Seller");
        using var s = seller.Client;
        var sid = await Seller(s);
        var draft = await Read(await b.PostAsJsonAsync("/api/v1/rfqs/drafts", Input(sid)));
        using var body = new MultipartFormDataContent();
        var pdf = new ByteArrayContent("%PDF-1.4 test"u8.ToArray());
        pdf.Headers.ContentType = new("application/pdf");
        body.Add(pdf, "file", "spec.pdf");
        var uploaded = await b.PostAsync($"/api/v1/rfqs/{draft.Id}/files", body);
        Assert.Equal(HttpStatusCode.OK, uploaded.StatusCode);
        var file = (await uploaded.Content.ReadFromJsonAsync<RfqFileResponse>())!;
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await s.GetAsync($"/api/v1/rfqs/{draft.Id}/files/{file.Id}")).StatusCode
        );
        draft = (await b.GetFromJsonAsync<RfqResponse>($"/api/v1/rfqs/{draft.Id}"))!;
        var open = await Read(await b.PostAsJsonAsync($"/api/v1/rfqs/{draft.Id}/actions", Action(draft, "Submit")));
        Assert.Equal(HttpStatusCode.OK, (await s.GetAsync($"/api/v1/rfqs/{draft.Id}/files/{file.Id}")).StatusCode);
        Assert.Single(open.Files);
        using var again = new MultipartFormDataContent();
        var content = new ByteArrayContent("%PDF-1.4 after"u8.ToArray());
        content.Headers.ContentType = new("application/pdf");
        again.Add(content, "file", "after.pdf");
        Assert.Equal(HttpStatusCode.Conflict, (await b.PostAsync($"/api/v1/rfqs/{draft.Id}/files", again)).StatusCode);
    }
}
