using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task IssuerAddress_UsesCompletedCompanyProfileWhenStorefrontIsEmpty_AndPrefersStorefront()
    {
        var fixture = await Seed();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.OnboardingRecords.Add(
                new OnboardingRecord
                {
                    OwnerId = fixture.Seller,
                    Role = "Seller",
                    Completed = true,
                    DraftJson = """{"company":{"address":"123 Company Street"}}""",
                    UpdatedAt = DateTimeOffset.UtcNow,
                }
            );
            await db.SaveChangesAsync();
        }
        var quotation = await Create(fixture.Seller, Input(fixture.Rfq));
        Assert.Equal("123 Company Street", quotation.SellerAddress);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var seller = await db.SellerProfiles.SingleAsync(x => x.OwnerUserId == fixture.Seller);
            seller.StorefrontJson = """{"address":"456 Public Office"}""";
            await db.SaveChangesAsync();
        }
        quotation = await Call(s => s.GetAsync(fixture.Seller, quotation.Id, default));
        Assert.Equal("456 Public Office", quotation.SellerAddress);
    }
}
