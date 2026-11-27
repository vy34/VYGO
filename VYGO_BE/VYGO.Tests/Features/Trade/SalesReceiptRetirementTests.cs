using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    // Seed historical receipt evidence directly; new receipts are no longer an API operation.
    private async Task<SalesDocumentResponse> LegacyReceipt(
        Guid buyer,
        SaveSalesRequest input,
        string state = "Confirmed"
    )
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var source = await db.Set<SalesDocument>()
            .AsNoTracking()
            .Include(d => d.Lines)
            .SingleAsync(d => d.Id == input.SourceId);
        var receipt = JsonSerializer.Deserialize<SalesDocument>(JsonSerializer.Serialize(source))!;
        receipt.Id = Guid.NewGuid();
        receipt.RootId = receipt.Id;
        receipt.SourceId = source.Id;
        receipt.Kind = "Receipt";
        receipt.State = state;
        receipt.Number = "LEGACY-" + receipt.Id.ToString("N");
        receipt.CompletedAt = null;
        receipt.RowVersion = [];
        receipt.Events = [];
        receipt.Holds = [];
        receipt.Approvals = [];
        receipt.Lines = input
            .Lines.Select(
                (line, position) =>
                {
                    var origin = source.Lines.Single(l => l.Id == line.SourceLineId);
                    return new SalesLine
                    {
                        DocumentId = receipt.Id,
                        SourceLineId = origin.Id,
                        ProductId = origin.ProductId,
                        Position = position,
                        Name = origin.Name,
                        Unit = origin.Unit,
                        Specifications = origin.Specifications,
                        Quantity = line.Quantity,
                        AcceptedQuantity = line.AcceptedQuantity,
                        RejectedQuantity = line.RejectedQuantity,
                        UnitPrice = origin.UnitPrice,
                        DiscountRate = origin.DiscountRate,
                        TaxTreatment = origin.TaxTreatment,
                        TaxCode = origin.TaxCode,
                        TaxRate = origin.TaxRate,
                        Net = origin.Net * line.Quantity / origin.Quantity,
                        Tax = origin.Tax * line.Quantity / origin.Quantity,
                        Total = origin.Total * line.Quantity / origin.Quantity,
                    };
                }
            )
            .ToList();
        receipt.Total = receipt.Lines.Sum(l => l.Total);
        db.Add(receipt);
        await db.SaveChangesAsync();
        return await Call(s => s.GetAsync(buyer, receipt.Id, default));
    }

    [Fact]
    public async Task Buyer_MustAcknowledgePaidShipment_WithoutManuallyCreatingReceipt()
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        var buyerDelivery = await Call(s => s.GetAsync(f.Buyer, delivery.Id, default));
        Assert.DoesNotContain("Create:Receipt", buyerDelivery.AllowedActions);
        await Error("SOURCE_UNAVAILABLE", () => Create(f.Buyer, Input(f.Rfq, delivery, "Receipt")));
        var invoice = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice")), "Confirm");
        Assert.DoesNotContain(
            "Create:Receipt",
            (await Call(s => s.GetAsync(f.Buyer, invoice.Id, default))).AllowedActions
        );
        await Error("SOURCE_UNAVAILABLE", () => Create(f.Buyer, Input(f.Rfq, invoice, "Receipt")));
        var beforePayment = await Flow(f.Buyer, order.Id);
        Assert.Contains("OUTSTANDING_BALANCE", beforePayment.CompletionBlockers);
        Assert.DoesNotContain("RECEIPT_OR_INSPECTION_PENDING", beforePayment.CompletionBlockers);
        Assert.Equal(0, beforePayment.Lines[0].Received);
        await Act(f.Seller, await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", order.Total)), "Confirm");
        await Error("ORDER_NOT_READY:AWAITING_RECEIPT", () => Act(f.Buyer, order, "Finalize"));
        await Act(f.Buyer, delivery, "AcknowledgeDelivery", "");
        order = await Act(f.Buyer, await Call(s => s.GetAsync(f.Buyer, order.Id, default)), "Finalize");
        Assert.Null(order.CompletedAt);
        order = await Act(f.Seller, order, "Finalize");
        Assert.NotNull(order.CompletedAt);
        var completed = await Flow(f.Buyer, order.Id);
        Assert.Empty(completed.CompletionBlockers);
        Assert.DoesNotContain(completed.Documents, d => d.Kind == "Receipt");
        using var scope = factory.Services.CreateScope();
        var line = await scope
            .ServiceProvider.GetRequiredService<VygoDbContext>()
            .Set<SalesLine>()
            .SingleAsync(l => l.DocumentId == order.Id);
        Assert.Equal(10, line.CompletedAcceptedQuantity);
    }

    [Theory]
    [InlineData("Draft")]
    [InlineData("PendingApproval")]
    [InlineData("Approved")]
    public async Task LegacyReceiptDraft_DoesNotBlockPaymentOrCompletion_AndCanBeCancelled(string state)
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        var receipt = await LegacyReceipt(f.Buyer, Input(f.Rfq, delivery, "Receipt"), state);
        Assert.Contains("Cancel", receipt.AllowedActions);
        Assert.DoesNotContain("Edit", receipt.AllowedActions);
        Assert.DoesNotContain("Confirm", receipt.AllowedActions);
        Assert.Equal("AwaitingReceipt", (await Call(s => s.GetAsync(f.Buyer, order.Id, default))).WorkflowStatus);
        await Act(f.Seller, await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", order.Total)), "Confirm");
        Assert.Contains("AWAITING_RECEIPT", (await Flow(f.Buyer, order.Id)).CompletionBlockers);
        await Act(f.Buyer, receipt, "Cancel");
        await Act(f.Buyer, delivery, "AcknowledgeDelivery");
        Assert.Empty((await Flow(f.Buyer, order.Id)).CompletionBlockers);
        order = await Act(f.Buyer, await Call(s => s.GetAsync(f.Buyer, order.Id, default)), "Finalize");
        order = await Act(f.Seller, order, "Finalize");
        Assert.NotNull(order.CompletedAt);
        Assert.Equal("Cancelled", (await Call(s => s.GetAsync(f.Buyer, receipt.Id, default))).State);
    }
}
