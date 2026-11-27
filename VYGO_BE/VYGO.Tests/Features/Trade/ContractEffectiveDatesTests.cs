using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task ContractDates_AreSavedEditableAndSharedWithTheBuyer()
    {
        var f = await Seed();
        var quote = await Quote(f);
        var from = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(5);
        var until = from.AddMonths(12);
        var contract = await Create(
            f.Seller,
            Input(f.Rfq, quote, "Contract", effectiveFrom: from, effectiveUntil: until)
        );
        var loaded = await Call(s => s.GetAsync(f.Seller, contract.Id, default));
        Assert.Equal(from, loaded.EffectiveFrom);
        Assert.Equal(until, loaded.EffectiveUntil);
        Assert.Null(loaded.ValidUntil);
        var input = Input(f.Rfq, quote, "Contract");
        var edited = await Call(s =>
            s.SaveAsync(
                f.Seller,
                contract.Id,
                new SaveSalesRequest
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = loaded.Version,
                    RfqId = f.Rfq,
                    SourceId = quote.Id,
                    Kind = "Contract",
                    Currency = input.Currency,
                    Market = input.Market,
                    ValidUntil = input.ValidUntil,
                    Destination = input.Destination,
                    PaymentTerms = input.PaymentTerms,
                    Lines = input.Lines,
                    EffectiveFrom = from.AddDays(1),
                    EffectiveUntil = until.AddDays(1),
                },
                default
            )
        );
        var sent = await Approved(f.Seller, edited);
        var buyerView = await Call(s => s.GetAsync(f.Buyer, sent.Id, default));
        Assert.Equal(from.AddDays(1), buyerView.EffectiveFrom);
        Assert.Equal(until.AddDays(1), buyerView.EffectiveUntil);
    }

    [Fact]
    public async Task ContractDates_RejectAnEndBeforeTheStart()
    {
        var f = await Seed();
        var quote = await Quote(f);
        var from = DateOnly.FromDateTime(DateTime.UtcNow);
        await Error(
            "CONTRACT_DATES_INVALID",
            () =>
                Create(f.Seller, Input(f.Rfq, quote, "Contract", effectiveFrom: from, effectiveUntil: from.AddDays(-1)))
        );
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task AcceptedContract_UsesItsOwnTermAfterTheConfirmationDeadline(bool openEnded)
    {
        var f = await Seed();
        var quote = await Quote(f);
        var from = DateOnly.FromDateTime(DateTime.UtcNow);
        var contract = await Approved(
            f.Seller,
            await Create(
                f.Seller,
                Input(
                    f.Rfq,
                    quote,
                    "Contract",
                    effectiveFrom: from,
                    effectiveUntil: openEnded ? null : from.AddYears(1)
                )
            )
        );
        contract = await Act(f.Buyer, contract, "Accept");
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var saved = await db.Set<SalesDocument>().SingleAsync(x => x.Id == contract.Id);
            saved.ValidUntil = DateTimeOffset.UtcNow.AddDays(-1);
            if (openEnded)
                saved.EffectiveUntil = null; // Existing contracts may have no end date.
            await db.SaveChangesAsync();
        }
        var loaded = await Call(s => s.GetAsync(f.Seller, contract.Id, default));
        Assert.Contains("Create:Order", loaded.AllowedActions);
        var order = await Create(f.Seller, Input(f.Rfq, loaded, "Order", 1));
        Assert.Null(order.EffectiveFrom);
        Assert.Null(order.EffectiveUntil);
        if (!openEnded)
        {
            using var scope = factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var saved = await db.Set<SalesDocument>().SingleAsync(x => x.Id == contract.Id);
            saved.EffectiveFrom = from.AddDays(-2);
            saved.EffectiveUntil = from.AddDays(-1);
            await db.SaveChangesAsync();
            var expired = await Call(s => s.GetAsync(f.Seller, contract.Id, default));
            Assert.DoesNotContain("Create:Order", expired.AllowedActions);
            await Error("SOURCE_UNAVAILABLE", () => Create(f.Seller, Input(f.Rfq, expired, "Order", 1)));
        }
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    [InlineData(true, true)]
    public async Task ContractDates_AreRequiredWhenSaving(bool missingStart, bool missingEnd)
    {
        var f = await Seed();
        var quote = await Quote(f);
        var input = Input(f.Rfq, quote, "Contract");
        await Error(
            "CONTRACT_DATES_INVALID",
            () =>
                Create(
                    f.Seller,
                    new SaveSalesRequest
                    {
                        RequestKey = Guid.NewGuid(),
                        RfqId = f.Rfq,
                        SourceId = quote.Id,
                        Kind = "Contract",
                        Currency = input.Currency,
                        Market = input.Market,
                        ValidUntil = input.ValidUntil,
                        Destination = input.Destination,
                        PaymentTerms = input.PaymentTerms,
                        Lines = input.Lines,
                        EffectiveFrom = missingStart ? null : input.EffectiveFrom,
                        EffectiveUntil = missingEnd ? null : input.EffectiveUntil,
                    }
                )
        );
    }

    [Fact]
    public async Task ContractDates_MissingEndCannotBeSavedOrSubmitted()
    {
        var f = await Seed();
        var quote = await Quote(f);
        var input = Input(f.Rfq, quote, "Contract");
        var contract = await Create(f.Seller, input);
        await Error(
            "CONTRACT_DATES_INVALID",
            () =>
                Call(s =>
                    s.SaveAsync(
                        f.Seller,
                        contract.Id,
                        new SaveSalesRequest
                        {
                            RequestKey = Guid.NewGuid(),
                            ExpectedVersion = contract.Version,
                            RfqId = f.Rfq,
                            SourceId = quote.Id,
                            Kind = "Contract",
                            Currency = input.Currency,
                            Market = input.Market,
                            Destination = input.Destination,
                            PaymentTerms = input.PaymentTerms,
                            Lines = input.Lines,
                            EffectiveFrom = input.EffectiveFrom,
                            EffectiveUntil = null,
                        },
                        default
                    )
                )
        );
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var saved = await db.Set<SalesDocument>().SingleAsync(x => x.Id == contract.Id);
            saved.EffectiveUntil = null;
            await db.SaveChangesAsync();
        }
        var legacy = await Call(s => s.GetAsync(f.Seller, contract.Id, default));
        await Error("CONTRACT_DATES_INVALID", () => Act(f.Seller, legacy, "Submit"));
    }
}
