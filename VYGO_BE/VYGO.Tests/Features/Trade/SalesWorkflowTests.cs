using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

[Collection("Authentication")]
public sealed partial class SalesWorkflowTests(AuthApiFactory factory)
{
    private async Task<T> Call<T>(Func<ISalesService, Task<T>> task)
    {
        using var scope = factory.Services.CreateScope();
        return await task(scope.ServiceProvider.GetRequiredService<ISalesService>());
    }

    private async Task<(Guid Seller, Guid Buyer, Guid Rfq)> Seed(bool withPolicy = true)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var seller = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            DisplayName = "Seller",
            CompanyName = "Sales supplier",
            UserName = Guid.NewGuid().ToString(),
        };
        var buyer = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            DisplayName = "Buyer",
            CompanyName = "Sales buyer",
            UserName = Guid.NewGuid().ToString(),
        };
        db.AddRange(seller, buyer);
        var profile = new SellerProfile
        {
            OwnerUserId = seller.Id,
            DisplayName = "Sales supplier",
            Status = SellerProfileStatus.Published,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        db.Add(profile);
        var rfq = new Rfq
        {
            BuyerId = buyer.Id,
            SellerProfileId = profile.Id,
            BuyerName = "Sales buyer",
            SellerName = "Sales supplier",
            Subject = "Coffee RFQ",
            Message = "Please quote coffee",
            RequestKey = Guid.NewGuid(),
            RequestFingerprint = new string('A', 64),
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow,
        };
        db.Add(rfq);
        db.Add(new MarketplaceSalesSettings { OrganizationId = seller.Id, RequireApproval = true });
        if (withPolicy)
            db.Add(
                new MarketplaceCommissionPolicy
                {
                    SellerId = seller.Id,
                    Rate = 0,
                    Terms = "Explicit free test policy",
                    CreatedBy = seller.Id,
                    CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-1),
                    AcceptedAt = DateTimeOffset.UtcNow.AddMinutes(-1),
                }
            );
        await db.SaveChangesAsync();
        return (seller.Id, buyer.Id, rfq.Id);
    }

    private static SaveSalesRequest Input(
        Guid rfq,
        SalesDocumentResponse? source = null,
        string kind = "Quotation",
        decimal? quantity = null,
        Guid? key = null,
        DateOnly? effectiveFrom = null,
        DateOnly? effectiveUntil = null,
        PaymentScheduleTerms? schedule = null,
        DateOnly? shipByOn = null,
        DateOnly? neededOn = null,
        bool omitShipmentDeadline = false
    ) =>
        new()
        {
            RfqId = rfq,
            Kind = kind,
            SourceId = source?.Id,
            RequestKey = key ?? Guid.NewGuid(),
            Currency = "VND",
            Market = "Domestic",
            ValidUntil = DateTimeOffset.UtcNow.AddDays(7),
            Destination = "Binh Duong warehouse",
            PaymentTerms = "30% deposit, balance on receipt",
            ExternalReference = $"ERP-{Guid.NewGuid():N}",
            Issuer = "External ERP",
            EffectiveFrom = kind == "Contract" ? effectiveFrom ?? DateOnly.FromDateTime(DateTime.UtcNow) : null,
            EffectiveUntil =
                kind == "Contract"
                    ? effectiveUntil ?? (effectiveFrom ?? DateOnly.FromDateTime(DateTime.UtcNow)).AddYears(1)
                    : null,
            PaidAmount = kind == "Payment" ? 100 : 0,
            InternalNotes = "PRIVATE COST AND MARGIN",
            PaymentScheduleTerms = schedule,
            ShipByOn =
                shipByOn
                ?? (
                    !omitShipmentDeadline && kind == "Quotation"
                        ? DateOnly.FromDateTime(DateTime.UtcNow.AddDays(14))
                        : null
                ),
            NeededOn = neededOn,
            Lines =
            [
                new()
                {
                    SourceLineId = source?.Lines[0].Id,
                    Name = "Coffee",
                    Unit = "tons",
                    Quantity = quantity ?? source?.Lines[0].Quantity ?? 10,
                    UnitPrice = 1000,
                    TaxTreatment = "NotDeclared",
                    AcceptedQuantity = kind == "Receipt" ? quantity ?? source!.Lines[0].Quantity : 0,
                },
            ],
        };

    private Task<SalesDocumentResponse> Create(Guid actor, SaveSalesRequest input) =>
        Call(s => s.SaveAsync(actor, null, input, default));

    private Task<SalesDocumentResponse> Act(
        Guid actor,
        SalesDocumentResponse d,
        string action,
        string message = "Reviewed and confirmed",
        Guid? key = null,
        Guid? hold = null,
        DateOnly? shipByOn = null,
        DateOnly? occurredOn = null
    ) =>
        Call(s =>
            s.ActAsync(
                actor,
                d.Id,
                new()
                {
                    RequestKey = key ?? Guid.NewGuid(),
                    ExpectedVersion = d.Version,
                    Action = action,
                    Message = message,
                    HoldId = hold,
                    ShipByOn = shipByOn,
                    OccurredOn = occurredOn,
                },
                default
            )
        );

    private async Task<SalesDocumentResponse> Approved(Guid seller, SalesDocumentResponse d)
    {
        return await Act(seller, d, "Submit");
    }

    private async Task<SalesDocumentResponse> Quote((Guid Seller, Guid Buyer, Guid Rfq) f)
    {
        var q = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq)));
        q = await Act(f.Seller, q, "Publish");
        return await Act(f.Buyer, q, "Accept");
    }

    private async Task<SalesDocumentResponse> Order((Guid Seller, Guid Buyer, Guid Rfq) f)
    {
        var q = await Quote(f);
        var d = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, q, "Order")));
        return await Act(f.Buyer, d, "Accept");
    }

    private static async Task Error(string code, Func<Task> task)
    {
        var e = await Assert.ThrowsAsync<TradeException>(task);
        Assert.Equal(code, e.Code);
    }

    [Fact]
    public async Task FullWorkflow_SeparatesAcceptance_Delivery_Receipt_Invoice_AndMoney()
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery", 4)), "Confirm");
        var receipt = await LegacyReceipt(f.Buyer, Input(f.Rfq, delivery, "Receipt", 3));
        Assert.Equal(3, receipt.Lines[0].AcceptedQuantity);
        var invoice = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, delivery, "Invoice", 4)), "Confirm");
        var payment = await DeclaredPayment(f.Buyer, Input(f.Rfq, invoice, "Payment"));
        Assert.DoesNotContain("Confirm", payment.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, payment, "Confirm"));
        payment = await Act(f.Seller, await Call(s => s.GetAsync(f.Seller, payment.Id, default)), "Confirm");
        Assert.Equal("Confirmed", payment.State);
        invoice = await Call(s => s.GetAsync(f.Buyer, invoice.Id, default));
        Assert.Equal(100, invoice.Paid);
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Equal(4, order.Lines[0].Delivered);
        Assert.Equal(3, order.Lines[0].Received);
        Assert.Equal(3, order.Lines[0].Accepted);
        await Error("SOURCE_QUANTITY_EXCEEDED", () => Create(f.Seller, Input(f.Rfq, order, "Delivery", 7)));
        await Error("SOURCE_UNAVAILABLE", () => Create(f.Seller, Input(f.Rfq, order, "Issue", 1)));
    }

    [Fact]
    public async Task Quotes_ArePrivateUntilPublished_AndCannotBeChangedByBuyerOrOutsider()
    {
        var f = await Seed();
        var q = await Create(f.Seller, Input(f.Rfq));
        await Error("SALES_NOT_FOUND", () => Call(s => s.GetAsync(f.Buyer, q.Id, default)));
        q = await Approved(f.Seller, q);
        await Error("SALES_NOT_FOUND", () => Call(s => s.GetAsync(f.Buyer, q.Id, default)));
        q = await Act(f.Seller, q, "Publish");
        var buyer = await Call(s => s.GetAsync(f.Buyer, q.Id, default));
        Assert.Empty(buyer.InternalNotes);
        Assert.Empty(buyer.Approvals);
        Assert.DoesNotContain(buyer.Events, x => x.Action is "Approve" or "Submit");
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, buyer, "Approve"));
        await Error("SALES_NOT_FOUND", () => Call(s => s.GetAsync(Guid.NewGuid(), q.Id, default)));
        var list = await Call(s => s.ListAsync(Guid.NewGuid(), null, null, null, 1, default));
        Assert.Empty(list.Items);
    }

    [Fact]
    public async Task IdempotencyAndVersion_ProtectCommands_WhileConcurrentOrdersAreAllowed()
    {
        var f = await Seed();
        var input = Input(f.Rfq);
        var q = await Create(f.Seller, input);
        Assert.Equal(q.Id, (await Create(f.Seller, input)).Id);
        await Error("REQUEST_KEY_REUSED", () => Create(f.Seller, Input(f.Rfq, key: input.RequestKey, quantity: 2)));
        var submitted = await Act(f.Seller, q, "Submit");
        await Error("REQUEST_CHANGED", () => Act(f.Seller, q, "Approve"));
        q = await Act(f.Seller, submitted, "Publish");
        q = await Act(f.Buyer, q, "Accept");
        var results = await Task.WhenAll(
            Create(f.Seller, Input(f.Rfq, q, "Order", 10)),
            Create(f.Seller, Input(f.Rfq, q, "Order", 10))
        );
        Assert.NotEqual(results[0].Id, results[1].Id);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, q, "Revise"));
    }

    [Fact]
    public async Task Revision_ReplacesOldOfferWithoutRewritingItsPrice_AndExpiredOffersCannotBeAccepted()
    {
        var f = await Seed();
        var q = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq)));
        q = await Act(f.Seller, q, "Publish");
        var revision = await Act(f.Seller, q, "Revise");
        Assert.Equal(q.RootId, revision.RootId);
        Assert.Equal(2, revision.Revision);
        revision = await Approved(f.Seller, revision);
        revision = await Act(f.Seller, revision, "Publish");
        var old = await Call(s => s.GetAsync(f.Buyer, q.Id, default));
        Assert.Equal("Superseded", old.State);
        Assert.Equal(q.Total, old.Total);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, old, "Accept"));
        using (var scope = factory.Services.CreateScope())
            await scope
                .ServiceProvider.GetRequiredService<VygoDbContext>()
                .Set<SalesDocument>()
                .Where(x => x.Id == revision.Id)
                .ExecuteUpdateAsync(x => x.SetProperty(d => d.ValidUntil, DateTimeOffset.UtcNow.AddHours(-1)));
        revision = await Call(s => s.GetAsync(f.Buyer, revision.Id, default));
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, revision, "Accept"));
    }

    [Fact]
    public async Task Contract_AllowsPartialOrders_ButReservedDraftsPreventOvercommitment()
    {
        var f = await Seed();
        var quote = await Quote(f);
        var contract = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, quote, "Contract")));
        contract = await Act(f.Buyer, contract, "Accept");
        var first = await Create(f.Seller, Input(f.Rfq, contract, "Order", 6));
        await Error("SOURCE_QUANTITY_EXCEEDED", () => Create(f.Seller, Input(f.Rfq, contract, "Order", 5)));
        await Act(f.Seller, first, "Cancel");
        var second = await Create(f.Seller, Input(f.Rfq, contract, "Order", 5));
        Assert.Equal(5, second.Lines[0].Quantity);
    }

    [Fact]
    public async Task Holds_RequireSeparateRelease_AndClosureRequiresBothParties()
    {
        var f = await Seed();
        var order = await Order(f);
        order = await Act(f.Seller, order, "Hold", "Awaiting inspection");
        order = await Act(f.Seller, order, "Hold", "Awaiting deposit");
        await Error("SOURCE_UNAVAILABLE", () => Create(f.Seller, Input(f.Rfq, order, "Delivery", 1)));
        order = await Act(f.Seller, order, "Release", hold: order.Holds[0].Id);
        Assert.Single(order.Holds, x => x.Active);
        await Error("DOCUMENT_ON_HOLD", () => Act(f.Seller, order, "Close"));
        order = await Act(f.Seller, order, "Release", hold: order.Holds.Single(x => x.Active).Id);
        order = await Act(f.Seller, order, "Close");
        Assert.Equal("Accepted", order.State);
        order = await Act(f.Seller, order, "Close");
        Assert.Equal("Accepted", order.State);
        order = await Act(f.Buyer, await Call(s => s.GetAsync(f.Buyer, order.Id, default)), "Close");
        Assert.Equal("Closed", order.State);
    }

    [Fact]
    public async Task MoneyCalculation_UsesDeterministicRounding_AndRejectsExcessDiscount()
    {
        var f = await Seed();
        var request = new SaveSalesRequest
        {
            RfqId = f.Rfq,
            RequestKey = Guid.NewGuid(),
            Currency = "VND",
            DocumentDiscount = 100000,
            Lines =
            [
                new()
                {
                    Name = "A",
                    Quantity = 100,
                    UnitPrice = 10000,
                    DiscountRate = 10,
                    TaxRate = 10,
                },
                new()
                {
                    Name = "B",
                    Quantity = 50,
                    UnitPrice = 10000,
                    TaxRate = 10,
                },
            ],
        };
        var q = await Create(f.Seller, request);
        Assert.Equal(1430000, q.Total);
        Assert.Equal(835714, q.Lines[0].Net);
        Assert.Equal(464286, q.Lines[1].Net);
        var otherRfq = await AdditionalRfq(f.Rfq);
        await Error(
            "DISCOUNT_EXCEEDS_AMOUNT",
            () =>
                Create(
                    f.Seller,
                    new SaveSalesRequest
                    {
                        RfqId = otherRfq,
                        RequestKey = Guid.NewGuid(),
                        DocumentDiscount = 1001,
                        Lines =
                        [
                            new()
                            {
                                Name = "A",
                                Quantity = 1,
                                UnitPrice = 1000,
                            },
                        ],
                    }
                )
        );
    }

    [Fact]
    public async Task TeamInvitation_MustBeAccepted_AndOperatorCannotApprove()
    {
        var f = await Seed();
        var person = Guid.NewGuid();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.Add(
                new ApplicationUser
                {
                    Id = person,
                    DisplayName = "Staff",
                    UserName = person.ToString(),
                    NormalizedEmail = $"{person}@STAFF.TEST".ToUpperInvariant(),
                }
            );
            await db.SaveChangesAsync();
        }
        await Call(s =>
            s.InviteAsync(
                f.Seller,
                new()
                {
                    OrganizationId = f.Seller,
                    Email = $"{person}@staff.test",
                    Role = "Operator",
                },
                default
            )
        );
        var q = await Create(f.Seller, Input(f.Rfq));
        await Error("SALES_NOT_FOUND", () => Call(s => s.GetAsync(person, q.Id, default)));
        await Call(s => s.JoinAsync(person, f.Seller, default));
        q = await Act(person, await Call(s => s.GetAsync(person, q.Id, default)), "Submit");
        using (var staffScope = factory.Services.CreateScope())
        {
            var request = await staffScope
                .ServiceProvider.GetRequiredService<ITradeService>()
                .GetAsync(person, f.Rfq, default);
            Assert.False(request.IsBuyer);
            Assert.DoesNotContain("CreateQuotation", request.AllowedActions);
            Assert.Equal(q.Id, request.QuotationId);
        }
        await Error("SALES_ACTION_FORBIDDEN", () => Act(person, q, "Approve"));
        Assert.Equal("Approved", q.State);
        Assert.DoesNotContain(q.Approvals, x => x.Active);
    }

    [Fact]
    public async Task Attachments_RespectDocumentVisibility_AndInternalScope()
    {
        var f = await Seed();
        var q = await Create(f.Seller, Input(f.Rfq));
        var shared = await Call(s =>
            s.UploadAsync(f.Seller, q.Id, "quote.pdf", "application/pdf", true, "%PDF-1.4 shared"u8.ToArray(), default)
        );
        var secret = await Call(s =>
            s.UploadAsync(f.Seller, q.Id, "cost.pdf", "application/pdf", false, "%PDF-1.4 private"u8.ToArray(), default)
        );
        await Error("SALES_NOT_FOUND", () => Call(s => s.FileAsync(f.Buyer, q.Id, shared.Id, default)));
        q = await Approved(f.Seller, await Call(s => s.GetAsync(f.Seller, q.Id, default)));
        q = await Act(f.Seller, q, "Publish");
        var view = await Call(s => s.GetAsync(f.Buyer, q.Id, default));
        Assert.Single(view.Files);
        Assert.Equal(shared.Id, view.Files[0].Id);
        Assert.NotEmpty((await Call(s => s.FileAsync(f.Buyer, q.Id, shared.Id, default))).Content);
        await Error("FILE_NOT_FOUND", () => Call(s => s.FileAsync(f.Buyer, q.Id, secret.Id, default)));
        await Error(
            "DOCUMENT_LOCKED",
            () =>
                Call(s =>
                    s.UploadAsync(
                        f.Seller,
                        q.Id,
                        "new.pdf",
                        "application/pdf",
                        true,
                        "%PDF-1.4 changed"u8.ToArray(),
                        default
                    )
                )
        );
    }

    [Fact]
    public async Task AcceptedContractSurvivesOriginalQuoteExpiry_AndPaymentCanBeRecordedAfterOrderClosure()
    {
        var f = await Seed();
        var quote = await Quote(f);
        var contract = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, quote, "Contract")));
        contract = await Act(f.Buyer, contract, "Accept");
        using (var scope = factory.Services.CreateScope())
            await scope
                .ServiceProvider.GetRequiredService<VygoDbContext>()
                .Set<SalesDocument>()
                .Where(x => x.Id == quote.Id)
                .ExecuteUpdateAsync(x => x.SetProperty(d => d.ValidUntil, DateTimeOffset.UtcNow.AddDays(-1)));
        var order = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, contract, "Order", 4)));
        order = await Act(f.Buyer, order, "Accept");
        var invoice = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice", 4)), "Confirm");
        await LegacyReceipt(f.Buyer, Input(f.Rfq, invoice, "Receipt", 4));
        await Error("INVOICE_BALANCE_REMAINS", () => Act(f.Seller, invoice, "Close"));
        order = await Act(f.Seller, order, "Close");
        order = await Act(f.Buyer, await Call(s => s.GetAsync(f.Buyer, order.Id, default)), "Close");
        var payment = await DeclaredPayment(f.Buyer, Input(f.Rfq, invoice, "Payment"));
        payment = await Act(f.Seller, await Call(s => s.GetAsync(f.Seller, payment.Id, default)), "Confirm");
        Assert.Equal("Confirmed", payment.State);
    }

    [Fact]
    public async Task Api_RequiresAuthentication()
    {
        using var guest = factory.NewClient();
        Assert.Equal(
            System.Net.HttpStatusCode.Unauthorized,
            (await guest.GetAsync("/api/v1/sales/documents")).StatusCode
        );
    }

    [Theory]
    [InlineData("Sequential")]
    [InlineData("All")]
    [InlineData("Any")]
    public async Task InternalApprovalRouting_IsIgnored_AndSubmissionIsDirect(string mode)
    {
        var f = await Seed();
        var staff = Guid.NewGuid();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.Add(
                new ApplicationUser
                {
                    Id = staff,
                    DisplayName = "Approver",
                    UserName = staff.ToString(),
                }
            );
            db.Add(
                new SalesTeamMember
                {
                    OrganizationId = f.Seller,
                    UserId = staff,
                    Name = "Approver",
                    Role = "Approver",
                    Accepted = true,
                }
            );
            await db.SaveChangesAsync();
        }
        var q = await Create(
            f.Seller,
            new SaveSalesRequest
            {
                RfqId = f.Rfq,
                RequestKey = Guid.NewGuid(),
                ApprovalMode = mode,
                ApproverIds = [f.Seller, staff],
                ValidUntil = DateTimeOffset.UtcNow.AddDays(2),
                Destination = "Warehouse",
                PaymentTerms = "On delivery",
                Lines =
                [
                    new()
                    {
                        Name = "Coffee",
                        Quantity = 10,
                        UnitPrice = 1000,
                        TaxTreatment = "NotDeclared",
                    },
                ],
            }
        );
        q = await Act(f.Seller, q, "Submit");
        Assert.DoesNotContain("Approve", q.AllowedActions);
        Assert.DoesNotContain("Return", q.AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(staff, q, "Approve"));
        Assert.Equal("Approved", q.State);
        Assert.DoesNotContain(q.Approvals, x => x.Active);
    }
}
