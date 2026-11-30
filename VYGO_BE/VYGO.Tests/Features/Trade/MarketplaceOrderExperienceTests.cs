using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private async Task<T> Ops<T>(Func<IMarketplaceOperations, Task<T>> task)
    {
        using var scope = factory.Services.CreateScope();
        return await task(scope.ServiceProvider.GetRequiredService<IMarketplaceOperations>());
    }

    private async Task<SalesDocumentResponse> Published((Guid Seller, Guid Buyer, Guid Rfq) f)
    {
        var q = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq)));
        return await Act(f.Seller, q, "Publish");
    }

    [Fact]
    public async Task BuyerPlacesPublishedQuote_SellerChangesTerms_BuyerMustAcceptAgain()
    {
        var f = await Seed();
        var q = await Published(f);
        var draft = await Create(f.Buyer, Input(f.Rfq, q, "Order", 3));
        Assert.True(draft.BuyerPlacedOrder);
        Assert.Empty(draft.InternalNotes);
        await Error("SALES_NOT_FOUND", () => Call(s => s.GetAsync(f.Seller, draft.Id, default)));
        Assert.DoesNotContain(
            (await Call(s => s.ListAsync(f.Seller, "Order", null, null, 1, default))).Items,
            x => x.Id == draft.Id
        );
        await Error(
            "SOURCE_PRICE_MISMATCH",
            () =>
                Create(
                    f.Buyer,
                    new()
                    {
                        RequestKey = Guid.NewGuid(),
                        Kind = "Order",
                        RfqId = f.Rfq,
                        SourceId = q.Id,
                        Lines =
                        [
                            new()
                            {
                                SourceLineId = q.Lines[0].Id,
                                Name = "Coffee",
                                Unit = "tons",
                                Quantity = 1,
                                UnitPrice = 1,
                                TaxTreatment = "NotDeclared",
                            },
                        ],
                    }
                )
        );
        draft = await Act(f.Buyer, draft, "PlaceOrder");
        Assert.Equal("AwaitingSeller", draft.State);
        Assert.Contains("ConfirmOrder", (await Call(s => s.GetAsync(f.Seller, draft.Id, default))).AllowedActions);
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, draft, "ConfirmOrder"));
        draft = await Act(f.Seller, draft, "ProposeChange", "Shipping destination requires updated delivery terms");
        var shipBy = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(4);
        var change = new SaveSalesRequest
        {
            RequestKey = Guid.NewGuid(),
            ExpectedVersion = draft.Version,
            RfqId = f.Rfq,
            Kind = "Order",
            SourceId = q.Id,
            Destination = "Revised warehouse",
            ShipByOn = shipBy,
            PaymentTerms = "Updated terms require buyer consent",
            ValidUntil = DateTimeOffset.UtcNow.AddDays(2),
            Lines =
            [
                new()
                {
                    SourceLineId = q.Lines[0].Id,
                    Name = "Coffee",
                    Unit = "tons",
                    Quantity = 3,
                    UnitPrice = 1200,
                    TaxTreatment = "NotDeclared",
                },
            ],
        };
        draft = await Call(s => s.SaveAsync(f.Seller, draft.Id, change, default));
        draft = await Approved(f.Seller, draft);
        Assert.Equal("Approved", draft.State);
        Assert.Equal(shipBy, draft.ShipByOn);
        Assert.Equal("Buyer", Assert.Single(draft.Guidance!.Tasks).ResponsibleParty);
        Assert.DoesNotContain("Create:Payment", draft.AllowedActions);
        Assert.Single(
            await Ops(s => s.NoticesAsync(f.Buyer, null, default)),
            n => n.DocumentId == draft.Id && n.Title.Contains("Order terms awaiting acceptance")
        );
        draft = await Act(f.Buyer, draft, "Accept");
        Assert.Equal(3600, draft.Total);
        Assert.Equal("Accepted", draft.State);
        Assert.Equal(shipBy, draft.ShipByOn);
        var other = await Seed();
        await Error("SALES_NOT_FOUND", () => Act(other.Buyer, draft, "Close"));
    }

    [Fact]
    public async Task CompleteMarketplacePurchase_DirectPaymentWithoutInvoice_AndAdminUsesSameActualReceipts()
    {
        var f = await Seed();
        var admin = await Admin();
        await Policy(admin, f.Seller, 5);
        var q = await Published(f);
        var order = await Create(f.Buyer, Input(f.Rfq, q, "Order"));
        order = await Act(f.Buyer, order, "PlaceOrder");
        order = await Act(f.Seller, order, "ConfirmOrder", shipByOn: order.RequestedDeliveryOn ?? order.ShipByOn);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        var pending = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 10000));
        Assert.Equal(0, (await Market(s => s.OrderAsync(admin, order.Id, default))).ConfirmedPaid);
        await Act(f.Seller, pending, "Confirm");
        var view = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Equal(10000, view.Money!.NetReceived);
        Assert.Equal(0, view.Money.Outstanding);
        Assert.Equal(10000, (await Market(s => s.OrderAsync(admin, order.Id, default))).ConfirmedPaid);
        Assert.Equal(0, (await Market(s => s.CommissionAsync(admin, order.Id, default))).Charge);
        var progress = await Flow(f.Buyer, order.Id);
        Assert.Empty(progress.CompletionBlockers);
        Assert.DoesNotContain(progress.Documents, x => x.Kind == "Invoice");
        order = await Act(f.Buyer, view, "Finalize");
        order = await Act(f.Seller, order, "Finalize");
        Assert.NotNull(order.CompletedAt);
        Assert.Equal("AwaitingCommissionPayment", order.WorkflowStatus);
        Assert.Equal(500, (await Flow(f.Seller, order.Id)).CommissionOutstanding);
        await Market(s =>
            s.CollectCommissionAsync(
                admin,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    Amount = 500,
                    Reference = "FEE-" + Guid.NewGuid(),
                    Issuer = "VYGO bank",
                },
                default
            )
        );
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.NotNull(order.CompletedAt);
    }

    [Fact]
    public async Task DirectOrderReturnRefund_AdjustsObligationAndFees_WithoutInvoiceOrCredit()
    {
        var f = await Seed();
        var admin = await Admin();
        await Policy(admin, f.Seller, 5);
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        var cash = await Act(
            f.Seller,
            await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 10000)),
            "Confirm"
        );
        await Act(f.Seller, await Create(f.Buyer, Input(f.Rfq, delivery, "Return", 2)), "Confirm");
        Assert.Contains("OVERPAYMENT_REQUIRES_REFUND", (await Flow(f.Buyer, order.Id)).CompletionBlockers);
        var refund = await CashWithEvidence(f.Seller, CashInput(f.Rfq, cash, "Refund", 2000));
        Assert.Equal(0, (await Market(s => s.CommissionAsync(admin, order.Id, default))).Charge);
        await Act(f.Buyer, refund, "Confirm");
        Assert.Empty((await Flow(f.Buyer, order.Id)).CompletionBlockers);
        var money = (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!;
        Assert.Equal(8000, money.Expected);
        Assert.Equal(2000, money.Refunded);
        Assert.Equal(0, money.Outstanding);
        Assert.Equal(0, (await Market(s => s.CommissionAsync(admin, order.Id, default))).Charge);
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        order = await Act(f.Buyer, order, "Finalize");
        await Act(f.Seller, order, "Finalize");
        Assert.Equal(400, (await Market(s => s.CommissionAsync(admin, order.Id, default))).Charge);
    }

    [Fact]
    public async Task NewBuyerOrder_CannotCommitWithoutSellerAcceptedFeePolicy_AndRetryIsSafe()
    {
        var f = await Seed(false);
        var admin = await Admin();
        var q = await Published(f);
        await Error(
            "COMMISSION_POLICY_INVALID",
            () =>
                Market(s =>
                    s.ProposePolicyAsync(
                        admin,
                        new() { SellerId = f.Seller, Terms = "Missing a rate must never imply a free policy" },
                        default
                    )
                )
        );
        var order = await Create(f.Buyer, Input(f.Rfq, q, "Order"));
        var key = Guid.NewGuid();
        var draftVersion = order.Version;
        await Error("COMMISSION_POLICY_REQUIRED", () => Act(f.Buyer, order, "PlaceOrder", key: key));
        Assert.Equal("Draft", (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).State);
        await Policy(admin, f.Seller, 3);
        order = await Act(f.Buyer, order, "PlaceOrder", key: key);
        Assert.Equal("AwaitingSeller", order.State);
        Assert.Equal(3, (await Market(s => s.CommissionAsync(admin, order.Id, default))).Rate);
        var replay = await Act(f.Buyer, order with { Version = draftVersion }, "PlaceOrder", key: key);
        Assert.Equal(order.Version, replay.Version);
    }

    [Fact]
    public async Task OptionalOwnerApproval_AndRfqDeadline_AreEnforcedAtPublication()
    {
        var f = await Seed();
        await Ops(s => s.SettingsAsync(f.Seller, f.Seller, false, default));
        var quote = await Create(f.Seller, Input(f.Rfq));
        quote = await Act(f.Seller, quote, "SendQuote");
        Assert.Equal("Published", quote.State);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var rfq = await db.Rfqs.SingleAsync(x => x.Id == f.Rfq);
            rfq.TermsJson = System.Text.Json.JsonSerializer.Serialize(
                new RfqTerms { ResponseDeadline = DateTimeOffset.UtcNow.AddMinutes(-1) }
            );
            await db.SaveChangesAsync();
        }
        var late = await Act(f.Seller, quote, "Revise");
        await Error("RFQ_RESPONSE_DEADLINE_PASSED", () => Act(f.Seller, late, "SendQuote"));
        var order = await Create(f.Buyer, Input(f.Rfq, quote, "Order"));
        Assert.Equal("AwaitingSeller", (await Act(f.Buyer, order, "PlaceOrder")).State);
        var notices = await Ops(s => s.NoticesAsync(f.Buyer, null, default));
        Assert.Contains(notices, n => n.DocumentId == quote.Id);
        await Error("SALES_FORBIDDEN", () => Ops(s => s.SettingsAsync(f.Buyer, f.Seller, true, default)));
    }

    [Fact]
    public async Task CommissionStatements_PreserveCutoff_SeparateCurrentBalance_AndRemindOnlyOncePerDay()
    {
        var f = await Seed();
        var admin = await Admin();
        await Policy(admin, f.Seller, 5);
        var order = await Order(f);
        await Act(f.Seller, await CashWithEvidence(f.Seller, CashInput(f.Rfq, order, "Advance", 4000)), "Confirm");
        Assert.Equal(4000, (await Market(s => s.OrderAsync(admin, order.Id, default))).ConfirmedPaid);
        Assert.Equal(0, (await Market(s => s.CommissionAsync(admin, order.Id, default))).Charge);
        await Act(f.Seller, await DeclaredPayment(f.Buyer, ScheduledCash(f.Rfq, order, 6000)), "Confirm");
        await GoodsCompletedWithCommission(f.Seller, f.Buyer, order);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var request = new FeeStatementRequest
        {
            RequestKey = Guid.NewGuid(),
            SellerId = f.Seller,
            PeriodFrom = today,
            PeriodTo = today,
            DueOn = today.AddDays(3),
        };
        var statement = await Ops(s => s.CreateStatementAsync(admin, request, default));
        Assert.Equal(500, statement.OutstandingSnapshot);
        Assert.Equal(500, statement.OutstandingNow);
        Assert.Equal(statement.Id, (await Ops(s => s.CreateStatementAsync(admin, request, default))).Id);
        await Ops(s => s.RemindStatementAsync(admin, statement.Id, default));
        await Ops(s => s.RemindStatementAsync(admin, statement.Id, default));
        var notices = await Ops(s => s.NoticesAsync(f.Seller, null, default));
        Assert.Single(notices, x => x.Title.Contains("Commission reminder"));
        var notice = notices.First();
        await Error("NOTICE_NOT_FOUND", () => Ops(s => s.NoticesAsync(f.Buyer, notice.Id, default)));
        Assert.NotNull(
            (await Ops(s => s.NoticesAsync(f.Seller, notice.Id, default))).Single(n => n.Id == notice.Id).ReadAt
        );
        await Market(s =>
            s.CollectCommissionAsync(
                admin,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    Amount = 500,
                    Reference = Guid.NewGuid().ToString(),
                    Issuer = "VYGO bank",
                },
                default
            )
        );
        var after = (await Ops(s => s.StatementsAsync(f.Seller, f.Seller, default))).Single();
        Assert.Equal(500, after.OutstandingSnapshot);
        Assert.Equal(0, after.OutstandingNow);
        await Error("STATEMENT_SETTLED", () => Ops(s => s.RemindStatementAsync(admin, statement.Id, default)));
        await Error("MARKETPLACE_ADMIN_REQUIRED", () => Ops(s => s.StatementsAsync(f.Buyer, f.Seller, default)));
    }

    [Fact]
    public async Task OptionalPrivateInvoiceDraft_DoesNotBlockSharedCompletionEvidence()
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await LegacyReceipt(f.Buyer, Input(f.Rfq, delivery, "Receipt"));
        await Act(f.Seller, await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", order.Total)), "Confirm");
        var invoiceDraft = await Create(f.Seller, Input(f.Rfq, order, "Invoice", 1));
        await Error("SALES_NOT_FOUND", () => Call(s => s.GetAsync(f.Buyer, invoiceDraft.Id, default)));
        Assert.Empty((await Flow(f.Buyer, order.Id)).CompletionBlockers);
        order = await Act(f.Seller, order, "Finalize");
        order = await Act(f.Buyer, order, "Finalize");
        Assert.NotNull(order.CompletedAt);
    }

    [Fact]
    public async Task BuyerDraftsAndConcurrentPlacement_AllowRepeatedQuotationOrders()
    {
        var f = await Seed();
        var quote = await Published(f);
        var first = await Create(f.Buyer, Input(f.Rfq, quote, "Order"));
        var second = await Create(f.Buyer, Input(f.Rfq, quote, "Order"));
        Assert.Equal(10, (await Call(s => s.SourceLinesAsync(f.Buyer, quote.Id, "Order", default)))[0].Available);
        var placed = await Task.WhenAll(Act(f.Buyer, first, "PlaceOrder"), Act(f.Buyer, second, "PlaceOrder"));
        Assert.All(placed, order => Assert.Equal("AwaitingSeller", order.State));
        Assert.NotEqual(placed[0].Id, placed[1].Id);
        Assert.Equal(10, (await Call(s => s.SourceLinesAsync(f.Buyer, quote.Id, "Order", default)))[0].Available);
    }

    [Fact]
    public async Task SellerCanRevisePublishedQuoteWhileBuyerOnlyHasAPrivateDraft()
    {
        var f = await Seed();
        var quote = await Published(f);
        var draft = await Create(f.Buyer, Input(f.Rfq, quote, "Order"));
        var revised = await Act(f.Seller, quote, "Revise");
        revised = await Approved(f.Seller, revised);
        await Act(f.Seller, revised, "Publish");
        await Error("SOURCE_UNAVAILABLE", () => Act(f.Buyer, draft, "PlaceOrder"));
    }

    [Fact]
    public async Task DeclinedBuyerOrder_ReleasesTheQuoteForARevisedPurchaseRequest()
    {
        var f = await Seed();
        var quote = await Published(f);
        var first = await Create(f.Buyer, Input(f.Rfq, quote, "Order"));
        first = await Act(f.Buyer, first, "PlaceOrder");
        await Act(f.Seller, first, "Decline");
        Assert.Equal(10, (await Call(s => s.SourceLinesAsync(f.Buyer, quote.Id, "Order", default)))[0].Available);
        var next = await Create(f.Buyer, Input(f.Rfq, quote, "Order", 3));
        next = await Act(f.Buyer, next, "PlaceOrder");
        Assert.Equal("AwaitingSeller", next.State);
    }

    [Fact]
    public async Task FullyDiscountedGoods_StillChargeTheAgreedOrderFee()
    {
        var f = await Seed();
        var quote = await Create(
            f.Seller,
            new()
            {
                RfqId = f.Rfq,
                RequestKey = Guid.NewGuid(),
                Destination = "Warehouse",
                PaymentTerms = "On receipt",
                ValidUntil = DateTimeOffset.UtcNow.AddDays(2),
                ShipByOn = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(14)),
                Fee = 100,
                Lines =
                [
                    new()
                    {
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 10,
                        UnitPrice = 1000,
                        DiscountRate = 100,
                        TaxTreatment = "NotDeclared",
                    },
                ],
            }
        );
        quote = await Approved(f.Seller, quote);
        quote = await Act(f.Seller, quote, "Publish");
        var order = await Create(
            f.Buyer,
            new()
            {
                RfqId = f.Rfq,
                RequestKey = Guid.NewGuid(),
                SourceId = quote.Id,
                Kind = "Order",
                Destination = "Warehouse",
                PaymentTerms = quote.PaymentTerms,
                ValidUntil = quote.ValidUntil,
                Lines =
                [
                    new()
                    {
                        SourceLineId = quote.Lines[0].Id,
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 5,
                        UnitPrice = 1000,
                        DiscountRate = 100,
                        TaxTreatment = "NotDeclared",
                    },
                ],
            }
        );
        Assert.Equal(50, order.Total);
        Assert.Equal(50, order.Money!.Expected);
        order = await Act(f.Buyer, order, "PlaceOrder");
        order = await Act(f.Seller, order, "ConfirmOrder", shipByOn: order.RequestedDeliveryOn ?? order.ShipByOn);
        await Act(f.Seller, await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 50)), "Confirm");
        Assert.Equal(0, (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).Money!.Outstanding);
    }
}
