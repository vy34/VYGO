using VYGO.Api.Features.Trade.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task OrderExperience_AmendmentHistoryPreservesEveryProposalAndResolutionForBothParties()
    {
        var f = await Seed();
        var order = await Order(f);
        var originalDestination = order.Destination;
        var date = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(10);
        var lines = order.Lines.Select(l => new OrderChangeLine(l.Id, l.Quantity, l.UnitPrice)).ToArray();
        foreach (var action in new[] { "Withdraw", "Reject", "Accept" })
        {
            var destination = $"Warehouse {action}";
            order = await Call(s =>
                s.OrderChangeAsync(
                    f.Seller,
                    order.Id,
                    new()
                    {
                        RequestKey = Guid.NewGuid(),
                        ExpectedVersion = order.Version,
                        Destination = destination,
                        NeededOn = date,
                        Reason = $"Delivery amendment {action}",
                        Lines = lines,
                    },
                    default
                )
            );
            var pending = Assert.Single(order.OrderChanges!.History, entry => entry.Status == "Pending");
            Assert.Equal(order.OrderChanges.Proposal!.Id, pending.Proposal.Id);
            Assert.Equal(destination, pending.Proposal.Destination);
            Assert.Null(pending.ResolvedAt);
            Assert.Null(pending.ResolvedByBuyer);
            order = await Call(s =>
                s.OrderChangeAsync(
                    action == "Withdraw" ? f.Seller : f.Buyer,
                    order.Id,
                    new()
                    {
                        RequestKey = Guid.NewGuid(),
                        ExpectedVersion = order.Version,
                        Action = action,
                    },
                    default
                )
            );
            Assert.Null(order.OrderChanges!.Proposal);
            Assert.Equal(action == "Accept" ? destination : originalDestination, order.Destination);
            date = date.AddDays(1);
        }
        foreach (var actor in new[] { f.Buyer, f.Seller })
        {
            var loaded = await Call(s => s.GetAsync(actor, order.Id, default));
            var history = loaded.OrderChanges!.History;
            Assert.Equal(new[] { "Accepted", "Rejected", "Withdrawn" }, history.Select(entry => entry.Status));
            Assert.Equal(new[] { 3, 2, 1 }, history.Select(entry => entry.Proposal.Revision));
            Assert.Equal("Warehouse Withdraw", history[2].Proposal.Destination);
            Assert.Equal("Delivery amendment Withdraw", history[2].Proposal.Reason);
            Assert.Equal(DateOnly.FromDateTime(DateTime.UtcNow).AddDays(10), history[2].Proposal.NeededOn);
            Assert.All(
                history,
                entry =>
                {
                    Assert.False(entry.Proposal.ProposedByBuyer);
                    Assert.NotNull(entry.ResolvedAt);
                    Assert.Equal(lines, entry.Proposal.Lines);
                }
            );
            Assert.True(history[0].ResolvedByBuyer);
            Assert.True(history[1].ResolvedByBuyer);
            Assert.False(history[2].ResolvedByBuyer);
        }
    }
}
