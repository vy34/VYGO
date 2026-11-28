using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task FutureContract_CannotSupplyNewOrdersOrSendEarlierDrafts(bool buyerPlaces)
    {
        var f = await Seed();
        var quote = await Quote(f);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var contract = await Approved(
            f.Seller,
            await Create(
                f.Seller,
                Input(f.Rfq, quote, "Contract", effectiveFrom: today, effectiveUntil: today.AddYears(1))
            )
        );
        contract = await Act(f.Buyer, contract, "Accept");
        var actor = buyerPlaces ? f.Buyer : f.Seller;
        var draft = await Create(actor, Input(f.Rfq, contract, "Order", 1));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db.Set<SalesDocument>()
                .Where(x => x.Id == contract.Id)
                .ExecuteUpdateAsync(update => update.SetProperty(d => d.EffectiveFrom, today.AddDays(1)));
        }
        var future = await Call(s => s.GetAsync(actor, contract.Id, default));
        Assert.DoesNotContain("Create:Order", future.AllowedActions);
        await Error("SOURCE_UNAVAILABLE", () => Create(actor, Input(f.Rfq, future, "Order", 1)));
        await Error("SOURCE_UNAVAILABLE", () => Act(actor, draft, buyerPlaces ? "PlaceOrder" : "Submit"));
        var filtered = await Call(s => s.ListAsync(actor, "Contract", null, null, 1, default, effectiveOnly: true));
        Assert.Empty(filtered.Items);
        Assert.Equal(0, filtered.TotalCount);
    }

    [Fact]
    public async Task EffectiveSources_AreFilteredBeforePagination_WithoutChangingRegularLists()
    {
        var f = await Seed();
        var valid = await Quote(f);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var template = await db.Set<SalesDocument>().SingleAsync(x => x.Id == valid.Id);
            for (var i = 0; i < 13; i++)
            {
                var expired = (SalesDocument)db.Entry(template).CurrentValues.ToObject();
                expired.Id = Guid.NewGuid();
                expired.RootId = expired.Id;
                expired.RowVersion = [];
                expired.Number = $"EXPIRED-{i}";
                expired.ValidUntil = DateTimeOffset.UtcNow.AddDays(-1);
                expired.UpdatedAt = DateTimeOffset.UtcNow;
                db.Add(expired);
            }
            await db.SaveChangesAsync();
        }
        var sources = await Call(s => s.ListAsync(f.Seller, "Quotation", null, null, 1, default, effectiveOnly: true));
        Assert.Equal(valid.Id, Assert.Single(sources.Items).Id);
        Assert.Equal(1, sources.TotalCount);
        Assert.Equal(1, sources.TotalPages);
        var regular = await Call(s => s.ListAsync(f.Seller, "Quotation", null, null, 1, default));
        Assert.Equal(14, regular.TotalCount);
        Assert.Equal(2, regular.TotalPages);
    }
}
