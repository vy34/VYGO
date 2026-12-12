using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task SellerPerformance_ListsAllProductsAndMatchesHistoricalOrdersAndRequests()
    {
        var f = await Seed();
        var order = await Order(f);
        Guid renamedId;
        Guid legacyId;
        Guid draftId;
        Guid requestedId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var rfq = await db.Rfqs.SingleAsync(x => x.Id == f.Rfq);
            var category = await db.SupplierCategories.Select(x => x.Code).FirstAsync();
            var entity = await db.Set<SalesDocument>().Include(x => x.Lines).SingleAsync(x => x.Id == order.Id);

            Product AddProduct(string name, ProductStatus status = ProductStatus.Published, string? nameEn = null)
            {
                var product = new Product
                {
                    SellerProfileId = rfq.SellerProfileId,
                    CategoryCode = category,
                    NameVi = name,
                    NameEn = nameEn,
                    Status = status,
                    Unit = "kg",
                    CreatedAt = DateTimeOffset.UtcNow,
                    UpdatedAt = DateTimeOffset.UtcNow,
                };
                db.Products.Add(product);
                return product;
            }

            renamedId = AddProduct("Renamed product").Id;
            legacyId = AddProduct("Legacy catalog name", nameEn: "Old order label").Id;
            draftId = AddProduct("Unsold draft", ProductStatus.Draft).Id;
            requestedId = AddProduct("Ambiguous item").Id;
            AddProduct("Ambiguous item");

            entity.Lines.Single().ProductId = renamedId;
            db.Set<SalesLine>().AddRange(
                new SalesLine
                {
                    DocumentId = entity.Id,
                    ProductId = renamedId,
                    Name = "Another old name",
                    Unit = "boxes",
                    Quantity = 2,
                    Total = 100,
                    Position = 1,
                },
                new SalesLine
                {
                    DocumentId = entity.Id,
                    Name = " old ORDER label ",
                    Unit = "kg",
                    Quantity = 5,
                    Total = 100,
                    Position = 2,
                },
                new SalesLine
                {
                    DocumentId = entity.Id,
                    Name = "Ambiguous item",
                    Unit = "kg",
                    Quantity = 1,
                    Total = 100,
                    Position = 3,
                }
            );
            rfq.ItemsJson = JsonSerializer.Serialize<RfqItemRequest[]>(
            [
                new() { ProductId = requestedId, Name = "Ambiguous item" },
                new() { ProductId = requestedId, Name = "Ambiguous item" },
                new() { Name = "Old order label" },
            ]);
            await db.SaveChangesAsync();
        }

        var result = await Call(s => s.SellerPerformanceAsync(f.Seller, 12, default));
        Assert.Equal(5, result.Products.Count);
        Assert.Equal(new[] { 1, 1, 0, 0, 0 }, result.Products.Select(product => product.Orders));
        var byProduct = result.Products.ToDictionary(product => product.ProductId);
        Assert.Equal("Renamed product", byProduct[renamedId].NameVi);
        Assert.Equal(2, byProduct[renamedId].Quantities.Count);
        Assert.Equal(1, byProduct[renamedId].Orders);
        Assert.Equal(order.Lines.Single().Total + 100, Assert.Single(byProduct[renamedId].OrderValues).Value);
        Assert.Equal(5, Assert.Single(byProduct[legacyId].Quantities).Quantity);
        Assert.Equal(1, byProduct[legacyId].QuoteRequests);
        Assert.True(byProduct[requestedId].IsPublic);
        Assert.Equal(1, byProduct[requestedId].QuoteRequests);
        Assert.Equal(0, byProduct[requestedId].Orders);
        Assert.False(byProduct[draftId].IsPublic);
        Assert.Equal("Draft", byProduct[draftId].Status);
        Assert.Equal(0, byProduct[draftId].Orders);
        Assert.Equal(1, result.UnassignedProductOrders);
        Assert.Empty((await Call(s => s.SellerPerformanceAsync(f.Buyer, 12, default))).Products);
    }

    [Fact]
    public async Task SellerPerformance_SummarisesMoneyConversionAndProducts_ForConfirmedOrders()
    {
        var f = await Seed();
        var order = await Order(f);

        var result = await Call(s => s.SellerPerformanceAsync(f.Seller, 12, default));
        Assert.Equal(12, result.Months);
        var money = Assert.Single(result.Money);
        Assert.Equal(order.Currency, money.Currency);
        Assert.Equal(1, money.Orders);
        Assert.Equal(order.Total, money.Ordered);
        Assert.Equal(0, money.Collected);
        Assert.Equal(money.Ordered, money.Outstanding);

        Assert.Equal(1, result.Conversion.Requests);
        Assert.Equal(1, result.Conversion.Quoted);
        Assert.Equal(1, result.Conversion.Won);
        Assert.NotNull(result.Conversion.MedianResponseHours);
        Assert.True(result.Conversion.MedianResponseHours >= 0);

        var product = Assert.Single(result.TopProducts);
        Assert.Equal(1, product.Orders);
        Assert.Equal(order.Lines.Sum(x => x.Quantity), product.Quantity);
        Assert.Equal(1, result.Buyers);
        Assert.Equal(0, result.RepeatBuyers);

        // Other parties see nothing of this seller's ledger.
        var buyer = await Call(s => s.SellerPerformanceAsync(f.Buyer, 12, default));
        Assert.Empty(buyer.Money);
        Assert.Equal(0, buyer.Conversion.Requests);
        Assert.Empty(buyer.TopProducts);
        Assert.Equal(0, (await Call(s => s.SellerPerformanceAsync(Guid.NewGuid(), 12, default))).Buyers);
        await Error("FILTER_INVALID", () => Call(s => s.SellerPerformanceAsync(f.Seller, 4, default)));
    }

    [Fact]
    public async Task SellerPerformance_LeavesOrdersAwaitingConfirmationOutOfMoney()
    {
        var f = await Seed();
        var quote = await Published(f);
        var order = await Create(f.Buyer, Input(f.Rfq, quote, "Order"));
        await Act(f.Buyer, order, "PlaceOrder");

        var result = await Call(s => s.SellerPerformanceAsync(f.Seller, 12, default));
        Assert.Empty(result.Money);
        Assert.Equal(1, result.Conversion.Quoted);
        Assert.Equal(0, result.Buyers);
    }

    [Theory]
    [InlineData(8, 1)]
    [InlineData(18, 0)]
    public async Task SellerPerformance_FiltersOrdersAndRequestsByPeriod(int ageInMonths, int expectedForYear)
    {
        var f = await Seed();
        var order = await Order(f);
        var createdAt = DateTimeOffset.UtcNow.AddMonths(-ageInMonths);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var savedOrder = await db.Set<SalesDocument>().FindAsync(order.Id);
            var rfq = await db.Rfqs.FindAsync(f.Rfq);
            savedOrder!.CreatedAt = createdAt;
            rfq!.CreatedAt = createdAt;
            rfq.SubmittedAt = createdAt;
            await db.SaveChangesAsync();
        }

        foreach (var (months, expected) in new[] { (6, 0), (12, expectedForYear), (0, 1) })
        {
            var result = await Call(s => s.SellerPerformanceAsync(f.Seller, months, default));
            Assert.Equal(months, result.Months);
            Assert.Equal(expected, result.Money.Sum(row => row.Orders));
            Assert.Equal(expected, result.TopProducts.Count);
            Assert.Equal(expected, result.Buyers);
            Assert.Equal(expected, result.Conversion.Requests);
            Assert.Equal(expected, result.Conversion.Quoted);
            Assert.Equal(expected, result.Conversion.Won);
        }
    }
}
