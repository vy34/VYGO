using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Controllers;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private async Task<IActionResult> InvoiceApi(Guid actor, Func<SalesController, Task<IActionResult>> call)
    {
        using var scope = factory.Services.CreateScope();
        var controller = new SalesController(scope.ServiceProvider.GetRequiredService<ISalesService>())
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", actor.ToString())], "test")),
                },
            },
        };
        return await call(controller);
    }

    private static void RetiredInvoice(IActionResult result)
    {
        var error = Assert.IsType<ObjectResult>(result);
        Assert.Equal(410, error.StatusCode);
        Assert.Equal("INVOICE_WORKFLOW_RETIRED", Assert.IsType<ProblemDetails>(error.Value).Title);
    }

    [Fact]
    public async Task InvoiceRetirement_PublicApiRejectsInvoiceCreditAndElectronicDrafts()
    {
        var f = await Seed();
        var order = await Order(f);
        foreach (var kind in new[] { "Invoice", "Credit" })
            RetiredInvoice(await InvoiceApi(f.Seller, c => c.Create(Input(f.Rfq, order, kind), default)));
        RetiredInvoice(await InvoiceApi(f.Seller, c => c.SourceLines(order.Id, "Invoice", default)));
        RetiredInvoice(await InvoiceApi(f.Seller, c => c.List("Invoice", null, null)));
        RetiredInvoice(await InvoiceApi(f.Seller, c => c.SettlementOptions(order.Id, "Allocate", default)));
        RetiredInvoice(await InvoiceApi(f.Buyer, c => c.Allocate(order.Id, new(), default)));
        var retired = new EInvoicesController();
        RetiredInvoice(retired.Get(order.Id));
        RetiredInvoice(retired.Save(order.Id));
        RetiredInvoice(retired.Profile(order.Id));
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.False(
            await db.Set<SalesDocument>().AnyAsync(x => x.RfqId == f.Rfq && (x.Kind == "Invoice" || x.Kind == "Credit"))
        );
    }

    [Fact]
    public async Task InvoiceRetirement_HidesActionsAndHistoricalInvoices_WithoutChangingExistingMoney()
    {
        var f = await Seed();
        var order = await Order(f);
        // Seed historical records through the compatibility service, not the retired public API.
        var invoice = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice")), "Confirm");
        await Act(f.Seller, await DeclaredPayment(f.Buyer, CashInput(f.Rfq, invoice, "Payment", 100)), "Confirm");
        var before = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        Assert.Equal(100m, before.Money!.Received);
        var result = Assert.IsType<OkObjectResult>(await InvoiceApi(f.Seller, c => c.Get(order.Id, default)));
        var visible = Assert.IsType<SalesDocumentResponse>(result.Value);
        Assert.DoesNotContain("Create:Invoice", visible.AllowedActions);
        Assert.DoesNotContain("Create:Credit", visible.AllowedActions);
        Assert.Equal(before.Money, visible.Money);
        var flow = Assert.IsType<SalesFlowResponse>(
            Assert.IsType<OkObjectResult>(await InvoiceApi(f.Seller, c => c.Flow(order.Id, default))).Value
        );
        Assert.DoesNotContain(flow.Documents, d => d.Kind is "Invoice" or "Credit");
        RetiredInvoice(await InvoiceApi(f.Buyer, c => c.Create(CashInput(f.Rfq, invoice, "Payment", 100), default)));
        RetiredInvoice(
            await InvoiceApi(
                f.Seller,
                c => c.Act(invoice.Id, new() { Action = "Confirm", ExpectedVersion = invoice.Version }, default)
            )
        );
        Assert.Equal(invoice.Total, (await Call(s => s.GetAsync(f.Seller, invoice.Id, default))).Total);
    }

    [Fact]
    public async Task InvoiceRetirement_OrderPaymentsRemainAvailableWithoutInvoices()
    {
        var f = await Seed();
        var order = await Order(f);
        var created = Assert.IsType<OkObjectResult>(
            await InvoiceApi(f.Buyer, c => c.Create(CashInput(f.Rfq, order, "Payment", 100), default))
        );
        var payment = Assert.IsType<SalesDocumentResponse>(created.Value);
        Assert.Equal(order.Id, payment.SourceId);
        Assert.Empty(payment.Allocations);
        var orderView = Assert.IsType<SalesDocumentResponse>(
            Assert.IsType<OkObjectResult>(await InvoiceApi(f.Buyer, c => c.Get(order.Id, default))).Value
        );
        Assert.Contains("Create:Payment", orderView.AllowedActions);
    }
}
