using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task SalesRegister_ReadsFewerSqlCommandsThanFullDocuments()
    {
        var fixture = await Seed();
        var order = await Order(fixture);
        await Create(fixture.Seller, Input(fixture.Rfq, order, "Delivery"));

        using var scope = factory.Services.CreateScope();
        var options = scope.ServiceProvider.GetRequiredService<DbContextOptions<VygoDbContext>>();
        var commands = 0;
        var measuredOptions = new DbContextOptionsBuilder<VygoDbContext>(options)
            .LogTo(_ => commands++, [RelationalEventId.CommandExecuted])
            .Options;
        await using var db = new VygoDbContext(measuredOptions);
        var sales = new SalesService(db);

        var full = await sales.ListAsync(fixture.Seller, "Order", null, null, 1, default);
        var fullCommands = commands;
        db.ChangeTracker.Clear();
        commands = 0;

        var register = await sales.RegisterAsync(
            fixture.Seller,
            "Order",
            null,
            null,
            1,
            default,
            null,
            null,
            new(),
            null
        );
        Assert.Equal(Assert.Single(full.Items).WorkflowStatus, Assert.Single(register.Items).WorkflowStatus);
        Assert.True(commands < fullCommands, $"Register ran {commands} SQL commands, full list ran {fullCommands}.");
    }
}
