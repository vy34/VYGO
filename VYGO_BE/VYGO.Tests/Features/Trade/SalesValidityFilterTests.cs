using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task List_FiltersExpiryBeforePagination_WithInclusiveStartAndExclusiveEnd()
    {
        var fixture = await Seed();
        var atStart = await Create(fixture.Seller, Input(fixture.Rfq));
        var atEndOfDay = await Create(fixture.Seller, Input(await AdditionalRfq(fixture.Rfq)));
        var outside = await Create(fixture.Seller, Input(await AdditionalRfq(fixture.Rfq)));
        var noExpiry = await Create(fixture.Seller, Input(await AdditionalRfq(fixture.Rfq)));
        var from = new DateTimeOffset(2026, 11, 14, 0, 0, 0, TimeSpan.FromHours(7));
        var before = from.AddDays(2);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var documents = await db.Set<SalesDocument>().Where(d => d.OrganizationId == fixture.Seller).ToListAsync();
            documents.Single(d => d.Id == atStart.Id).ValidUntil = from;
            documents.Single(d => d.Id == atEndOfDay.Id).ValidUntil = before.AddTicks(-1);
            documents.Single(d => d.Id == outside.Id).ValidUntil = before;
            documents.Single(d => d.Id == noExpiry.Id).ValidUntil = null;
            await db.SaveChangesAsync();
        }
        var filtered = await Call(s =>
            s.ListAsync(fixture.Seller, "Quotation", null, null, 1, default, null, from, before)
        );
        Assert.Equal(2, filtered.TotalCount);
        Assert.Contains(filtered.Items, d => d.Id == atStart.Id);
        Assert.Contains(filtered.Items, d => d.Id == atEndOfDay.Id);
        var startOnly = await Call(s => s.ListAsync(fixture.Seller, "Quotation", null, null, 1, default, null, from));
        Assert.Equal(3, startOnly.TotalCount);
        var endOnly = await Call(s =>
            s.ListAsync(fixture.Seller, "Quotation", null, null, 1, default, null, validUntilBefore: before)
        );
        Assert.Equal(2, endOnly.TotalCount);
        await Error(
            "FILTER_INVALID",
            () => Call(s => s.ListAsync(fixture.Seller, "Quotation", null, null, 1, default, null, before, from))
        );
    }
}
