using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task DeliveryPolicy_PastQuotationEstimateAllowsThreeIndependentOrdersAndActualReceipt()
    {
        var f = await Seed();
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var estimate = today.AddDays(-1);
        var quote = await Act(
            f.Seller,
            await Create(f.Seller, DeliveryQuoteInput(f.Rfq, "EstimatedDate", estimate)),
            "SendQuote"
        );
        var orders = new List<SalesDocumentResponse>();
        foreach (var date in new[] { today, today.AddDays(5), today.AddDays(15) })
        {
            var order = await Create(f.Buyer, DeliveryOrderInput(f.Rfq, quote, date));
            order = await Act(f.Buyer, order, "PlaceOrder");
            Assert.Equal(date, order.RequestedDeliveryOn);
            Assert.Null(order.OfficialDeliveryOn);
            order = await Act(f.Seller, order, "ConfirmOrder", shipByOn: date);
            Assert.Equal(date, order.OfficialDeliveryOn);
            Assert.Equal(quote.Id, order.SourceId);
            orders.Add(order);
        }
        Assert.Equal(estimate, (await Call(s => s.GetAsync(f.Buyer, quote.Id, default))).QuotedDeliveryOn);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db.Set<SalesDocument>()
                .Where(d => d.Id == quote.Id)
                .ExecuteUpdateAsync(update =>
                    update.SetProperty(d => d.ValidUntil, DateTimeOffset.UtcNow.AddMinutes(-1))
                );
        }
        await Error("SOURCE_UNAVAILABLE", () => Create(f.Buyer, DeliveryOrderInput(f.Rfq, quote, today)));

        var first = orders[0];
        var partial = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, first, "Delivery", 4)), "Confirm");
        await Act(f.Buyer, partial, "AcknowledgeDelivery");
        Assert.Null((await Call(s => s.GetAsync(f.Buyer, first.Id, default))).ActualDeliveryOn);
        var remaining = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, first, "Delivery", 6)), "Confirm");
        await Act(f.Buyer, remaining, "AcknowledgeDelivery");
        Assert.Equal(today, (await Call(s => s.GetAsync(f.Buyer, first.Id, default))).ActualDeliveryOn);
        foreach (var order in orders)
        {
            var current = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
            Assert.Equal(order.OfficialDeliveryOn, current.OfficialDeliveryOn);
            Assert.Equal(order.RequestedDeliveryOn, current.RequestedDeliveryOn);
        }
    }

    [Fact]
    public async Task DeliveryPolicy_ProcessingWarningConfirmationAndAmendmentHistory()
    {
        var f = await Seed();
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var draft = await Create(f.Seller, DeliveryQuoteInput(f.Rfq, "ProcessingTime"));
        await Error("DELIVERY_LEAD_DAYS_INVALID", () => Act(f.Seller, draft, "SendQuote"));
        var corrected = await Call(s =>
            s.SaveAsync(
                f.Seller,
                draft.Id,
                DeliveryQuoteInput(f.Rfq, "ProcessingTime", days: 5, version: draft.Version),
                default
            )
        );
        var quote = await Act(f.Seller, corrected, "SendQuote");
        await Error(
            "REQUESTED_DELIVERY_PAST",
            () => Create(f.Buyer, DeliveryOrderInput(f.Rfq, quote, today.AddDays(-1)))
        );
        var order = await Act(f.Buyer, await Create(f.Buyer, DeliveryOrderInput(f.Rfq, quote, today)), "PlaceOrder");
        Assert.Equal(today.AddDays(5), order.ExpectedDeliveryOn);
        Assert.True(order.RequestedDeliveryBeforeLeadTime);
        await Error("SHIPMENT_DEADLINE_PAST", () => Act(f.Seller, order, "ConfirmOrder", shipByOn: today.AddDays(-1)));
        var confirmedDate = today.AddDays(6);
        order = await Act(f.Seller, order, "ConfirmOrder", shipByOn: confirmedDate);
        Assert.Equal(confirmedDate, order.OfficialDeliveryOn);
        Assert.Equal(today, order.RequestedDeliveryOn);
        Assert.Null(order.ProposedDeliveryOn);
        Assert.False(Assert.Single(order.DeliveryDateHistory).AgreedByBuyer);

        var updated = confirmedDate.AddDays(2);
        order = await AmendDelivery(f.Buyer, order, "Propose", updated);
        Assert.Equal(confirmedDate, order.OfficialDeliveryOn);
        await Error("CASE_COUNTERPARTY_REQUIRED", () => AmendDelivery(f.Buyer, order, "Accept"));
        order = await AmendDelivery(f.Seller, order, "Accept");
        Assert.Equal(updated, order.OfficialDeliveryOn);
        Assert.Equal(today, order.RequestedDeliveryOn);
        Assert.Equal(today.AddDays(5), order.ExpectedDeliveryOn);
        Assert.Collection(
            order.DeliveryDateHistory,
            change =>
            {
                Assert.Equal(confirmedDate, change.PreviousOn);
                Assert.Equal(updated, change.OfficialOn);
            },
            change =>
            {
                Assert.Null(change.PreviousOn);
                Assert.Equal(confirmedDate, change.OfficialOn);
            }
        );
        var rush = await Act(f.Buyer, await Create(f.Buyer, DeliveryOrderInput(f.Rfq, quote, today)), "PlaceOrder");
        rush = await Act(f.Seller, rush, "ConfirmOrder", shipByOn: today);
        Assert.Equal(today, rush.OfficialDeliveryOn);
        Assert.Equal(today.AddDays(5), rush.ExpectedDeliveryOn);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db.Set<SalesDocument>()
                .Where(d => d.Id == order.Id)
                .ExecuteUpdateAsync(update => update.SetProperty(d => d.CompletedAt, DateTimeOffset.UtcNow));
        }
        await Error("DOCUMENT_LOCKED", () => AmendDelivery(f.Buyer, order, "Propose", updated.AddDays(1)));
    }

    [Fact]
    public async Task DeliveryPolicy_LimitedQuotationReservesOnPlacementAndReleasesOnCancellation()
    {
        var f = await Seed();
        var today = PaymentScheduleCalculator.Date(DateTimeOffset.UtcNow, null);
        var quote = await Act(
            f.Seller,
            await Create(f.Seller, DeliveryQuoteInput(f.Rfq, "AtOrder", limited: true)),
            "SendQuote"
        );
        var undated = await Create(f.Buyer, DeliveryOrderInput(f.Rfq, quote, null));
        await Error("REQUESTED_DELIVERY_REQUIRED", () => Act(f.Buyer, undated, "PlaceOrder"));
        var drafts = new[]
        {
            await Create(f.Buyer, DeliveryOrderInput(f.Rfq, quote, today, 6)),
            await Create(f.Buyer, DeliveryOrderInput(f.Rfq, quote, today.AddDays(1), 6)),
        };
        async Task<SalesDocumentResponse?> TryPlace(SalesDocumentResponse draft)
        {
            try
            {
                return await Act(f.Buyer, draft, "PlaceOrder");
            }
            catch (TradeException error) when (error.Code == "SOURCE_QUANTITY_EXCEEDED")
            {
                return null;
            }
        }
        var results = await Task.WhenAll(drafts.Select(TryPlace));
        var first = Assert.Single(results.OfType<SalesDocumentResponse>());
        var second = Assert.Single(drafts, draft => draft.Id != first.Id);
        Assert.Equal(
            4m,
            Assert.Single(await Call(s => s.SourceLinesAsync(f.Buyer, quote.Id, "Order", default))).Available
        );
        first = await Act(f.Buyer, first, "Cancel");
        await Error("DOCUMENT_LOCKED", () => AmendDelivery(f.Buyer, first, "Propose", today.AddDays(1)));
        second = await Act(f.Buyer, second, "PlaceOrder");
        second = await Act(f.Seller, second, "ConfirmOrder", shipByOn: second.RequestedDeliveryOn ?? second.ShipByOn);
        var third = await Create(f.Buyer, DeliveryOrderInput(f.Rfq, quote, today.AddDays(2), 4));
        third = await Act(f.Buyer, third, "PlaceOrder");
        Assert.Equal(
            0m,
            Assert.Single(await Call(s => s.SourceLinesAsync(f.Buyer, quote.Id, "Order", default))).Available
        );
        await AmendDelivery(f.Buyer, second, "Propose", today.AddDays(3), 7);
        second = await Call(s => s.GetAsync(f.Seller, second.Id, default));
        await Error("SOURCE_QUANTITY_EXCEEDED", () => AmendDelivery(f.Seller, second, "Accept"));
        await Act(f.Seller, third, "Decline");
        second = await AmendDelivery(f.Seller, second, "Accept");
        Assert.Equal(7m, Assert.Single(second.Lines).Quantity);
    }

    private static SaveSalesRequest DeliveryQuoteInput(
        Guid rfq,
        string mode,
        DateOnly? date = null,
        int? days = null,
        bool limited = false,
        string version = ""
    ) =>
        new()
        {
            RfqId = rfq,
            RequestKey = Guid.NewGuid(),
            ExpectedVersion = version,
            Market = "Domestic",
            Currency = "VND",
            ValidUntil = DateTimeOffset.UtcNow.AddDays(7),
            Destination = "Warehouse",
            PaymentTerms = "On receipt",
            DeliveryMode = mode,
            DeliveryLeadDays = days,
            QuotedDeliveryOn = date,
            LimitOrderQuantity = limited,
            Lines = Input(rfq).Lines,
        };

    private static SaveSalesRequest DeliveryOrderInput(
        Guid rfq,
        SalesDocumentResponse quote,
        DateOnly? requested,
        int quantity = 10
    ) =>
        new()
        {
            Kind = "Order",
            SourceId = quote.Id,
            RfqId = rfq,
            RequestKey = Guid.NewGuid(),
            Currency = quote.Currency,
            Market = quote.Market,
            ValidUntil = quote.ValidUntil,
            Destination = quote.Destination,
            PaymentTerms = quote.PaymentTerms,
            RequestedDeliveryOn = requested,
            Lines = Input(rfq, quote, "Order", quantity).Lines,
        };

    private Task<SalesDocumentResponse> AmendDelivery(
        Guid actor,
        SalesDocumentResponse order,
        string action,
        DateOnly? date = null,
        decimal? quantity = null
    ) =>
        Call(s =>
            s.OrderChangeAsync(
                actor,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Action = action,
                    Destination = order.Destination,
                    ShipByOn = date,
                    Reason = "Agree a new delivery date",
                    Lines = order
                        .Lines.Select(l => new OrderChangeLine(l.Id, quantity ?? l.Quantity, l.UnitPrice))
                        .ToArray(),
                },
                default
            )
        );
}
