using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task OrderFromLegacyQuote_UsesBuyerBusinessProfileForDisplayAndNewDocument()
    {
        var f = await Seed();
        var quote = await Create(f.Seller, Input(f.Rfq));
        quote = await Act(f.Seller, quote, "SendQuote");
        quote = await Act(f.Buyer, quote, "Accept");
        var oldName = quote.BuyerName;
        const string legalName = "Công ty TNHH Nông Sản Việt";
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.Add(
                new OnboardingRecord
                {
                    OwnerId = f.Buyer,
                    Role = "Buyer",
                    Completed = true,
                    DraftJson = JsonSerializer.Serialize(
                        new { profile = new { companyName = "  " + legalName + "  " } }
                    ),
                }
            );
            await db.SaveChangesAsync();
        }
        foreach (var actor in new[] { f.Seller, f.Buyer })
        {
            var viewed = await Call(s => s.GetAsync(actor, quote.Id, default));
            Assert.Equal(legalName, viewed.BuyerName);
            Assert.Equal(quote.SellerName, viewed.SellerName);
        }
        var order = await Create(f.Seller, Input(f.Rfq, quote, "Order"));
        Assert.Equal(legalName, order.BuyerName);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            Assert.Equal(legalName, (await db.Set<SalesDocument>().SingleAsync(x => x.Id == order.Id)).BuyerName);
            Assert.Equal(oldName, (await db.Set<SalesDocument>().SingleAsync(x => x.Id == quote.Id)).BuyerName);
            Assert.Equal(oldName, (await db.Rfqs.SingleAsync(x => x.Id == f.Rfq)).BuyerName);
            var profile = await db.OnboardingRecords.SingleAsync(x => x.OwnerId == f.Buyer && x.Role == "Buyer");
            profile.DraftJson = "{}";
            await db.SaveChangesAsync();
        }
        Assert.Equal(oldName, (await Call(s => s.GetAsync(f.Seller, quote.Id, default))).BuyerName);
    }
}
