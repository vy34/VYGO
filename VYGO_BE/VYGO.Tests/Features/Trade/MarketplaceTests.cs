using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private async Task<Guid> Admin()
    {
        using var scope = factory.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var user = new ApplicationUser { Id = Guid.NewGuid(), UserName = Guid.NewGuid().ToString(), DisplayName = "Marketplace operator" }; db.Add(user);
        var role = await db.Roles.SingleAsync(x => x.Name == "Admin"); db.Add(new IdentityUserRole<Guid> { RoleId = role.Id, UserId = user.Id }); await db.SaveChangesAsync(); return user.Id;
    }
    private async Task<T> Market<T>(Func<IMarketplaceService, Task<T>> task)
    { using var scope = factory.Services.CreateScope(); return await task(scope.ServiceProvider.GetRequiredService<IMarketplaceService>()); }
    private async Task Policy(Guid admin, Guid seller, decimal rate)
    {
        var p = await Market(s => s.ProposePolicyAsync(admin, new() { SellerId = seller, Rate = rate, Terms = "Fee on actual seller receipts net of confirmed refunds; seller pays VYGO separately." }, default));
        await Market(s => s.AcceptPolicyAsync(seller, p.Id, default));
    }
    [Fact]
    public async Task MarketplaceAdmin_CanMonitorCommittedOrders_ButCannotActAsBuyerOrSeller()
    {
        var f = await Seed(); var admin = await Admin(); var order = await Order(f);
        var list = await Market(s => s.OrdersAsync(admin, order.Number, null, 1, default)); Assert.Contains(list.Items, x => x.Id == order.Id);
        var detail = await Market(s => s.OrderAsync(admin, order.Id, default)); Assert.Equal(f.Seller, detail.Order.SellerId); Assert.Equal(10, detail.Lines[0].Ordered);
        Assert.DoesNotContain(detail.Events, x => x.Message.Contains("PRIVATE"));
        await Error("MARKETPLACE_ADMIN_REQUIRED", () => Market(s => s.OrdersAsync(f.Seller, null, null, 1, default)));
        await Error("SALES_NOT_FOUND", () => Act(admin, order, "Hold"));
        using var guest = factory.NewClient(); Assert.Equal(System.Net.HttpStatusCode.Unauthorized, (await guest.GetAsync("/api/v1/admin/marketplace/orders")).StatusCode);
    }
    [Fact]
    public async Task Commission_CountsDepositsOnce_AdjustsRefunds_AndKeepsSellerFeePaymentsSeparate()
    {
        var f = await Seed(); var admin = await Admin(); await Policy(admin, f.Seller, 5); var order = await Order(f);
        var pending = await Create(f.Buyer, CashInput(f.Rfq, order, "Advance", 4000));
        Assert.Equal(0, (await Market(s => s.CommissionAsync(admin, order.Id, default))).Charge);
        var deposit = await Act(f.Seller, pending, "Confirm");
        var fee = await Market(s => s.CommissionAsync(admin, order.Id, default)); Assert.Equal(4000, fee.ActualCollected); Assert.Equal(200, fee.Charge);
        var invoice = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice")), "Confirm");
        deposit = await Allocate(f.Seller, deposit, new SalesAllocationInput { InvoiceId = invoice.Id, Amount = 4000 });
        fee = await Market(s => s.CommissionAsync(admin, order.Id, default)); Assert.Equal(200, fee.Charge); Assert.Single(fee.Entries);
        var payment = await DeclaredPayment(f.Buyer, new() { RequestKey = Guid.NewGuid(), RfqId = f.Rfq, SourceId = invoice.Id, Kind = "Payment", PaidAmount = 6000, Issuer = "Company bank statement", ExternalReference = "BALANCE-002" }); await Act(f.Seller, payment, "Confirm");
        fee = await Market(s => s.CommissionAsync(admin, order.Id, default)); Assert.Equal(10000, fee.ActualCollected); Assert.Equal(500, fee.Outstanding);
        var request = new CommissionReceiptRequest { RequestKey = Guid.NewGuid(), Amount = 500, Issuer = "VYGO bank", Reference = Guid.NewGuid().ToString() };
        fee = await Market(s => s.CollectCommissionAsync(admin, order.Id, request, default)); Assert.Equal(500, fee.Paid); Assert.Equal(0, fee.Outstanding);
        Assert.Single((await Market(s => s.CollectCommissionAsync(admin, order.Id, request, default))).Receipts);
        Assert.Equal(10000, (await Call(s => s.GetAsync(f.Buyer, invoice.Id, default))).Paid);
        var refund = await Create(f.Seller, CashInput(f.Rfq, deposit, "Refund", 2000, [new() { InvoiceId = invoice.Id, Amount = 2000 }]));
        Assert.Equal(500, (await Market(s => s.CommissionAsync(f.Seller, order.Id, default))).Charge);
        await Act(f.Buyer, refund, "Confirm"); fee = await Market(s => s.CommissionAsync(f.Seller, order.Id, default));
        Assert.Equal(8000, fee.ActualCollected); Assert.Equal(400, fee.Charge); Assert.Equal(100, fee.SellerCredit); Assert.Contains(fee.Entries, e => e.ChargeChange == -100);
        await Error("MARKETPLACE_ADMIN_REQUIRED", () => Market(s => s.CommissionAsync(f.Buyer, order.Id, default)));
        await Error("MARKETPLACE_ADMIN_REQUIRED", () => Market(s => s.CollectCommissionAsync(f.Seller, order.Id, request, default)));
    }
    [Fact]
    public async Task Commission_RateIsFrozenPerOrder_AndMissingPolicyDoesNotMeanFree()
    {
        var f = await Seed(false); var admin = await Admin(); var quote = await Quote(f);
        var order = await Create(f.Seller, Input(f.Rfq, quote, "Order"));
        await Error("COMMISSION_POLICY_REQUIRED", () => Act(f.Seller, order, "Submit"));
        using (var scope = factory.Services.CreateScope()) await scope.ServiceProvider.GetRequiredService<VygoDbContext>().Set<VYGO.Api.Features.Trade.Models.SalesDocument>().Where(x => x.Id == order.Id).ExecuteUpdateAsync(x => x.SetProperty(d => d.State, "Accepted"));
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        await Act(f.Seller, await Create(f.Seller, CashInput(f.Rfq, order, "Advance", 1000)), "Confirm");
        var missing = await Market(s => s.CommissionAsync(admin, order.Id, default)); Assert.Null(missing.Rate); Assert.Equal(1000, missing.ActualCollected); Assert.Equal(0, missing.Charge);
        var p = await Market(s => s.ProposePolicyAsync(admin, new() { SellerId = f.Seller, Rate = 3, Terms = "Separate marketplace commission on net actual receipts" }, default));
        await Error("COMMISSION_POLICY_REQUIRED", () => Market(s => s.AdoptPolicyAsync(f.Seller, order.Id, Guid.NewGuid(), default)));
        await Error("COMMISSION_POLICY_NOT_FOUND", () => Market(s => s.AcceptPolicyAsync(f.Buyer, p.Id, default)));
        await Market(s => s.AcceptPolicyAsync(f.Seller, p.Id, default));
        var key = Guid.NewGuid(); var fee = await Market(s => s.AdoptPolicyAsync(f.Seller, order.Id, key, default)); Assert.Equal(3, fee.Rate); Assert.Equal(30, fee.Charge);
        Assert.Single((await Market(s => s.AdoptPolicyAsync(f.Seller, order.Id, key, default))).Entries);
        await Policy(admin, f.Seller, 8); Assert.Equal(3, (await Market(s => s.CommissionAsync(admin, order.Id, default))).Rate);
        await Error("COMMISSION_RATE_LOCKED", () => Market(s => s.AdoptPolicyAsync(f.Seller, order.Id, Guid.NewGuid(), default)));
    }
    [Fact]
    public async Task Commission_MultiInvoicePayment_AllocatesRevenueToCorrectOrder()
    {
        var f = await Seed(); var admin = await Admin(); await Policy(admin, f.Seller, 10);
        var quote = await Quote(f); var contract = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, quote, "Contract"))); contract = await Act(f.Buyer, contract, "Accept");
        var a = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, contract, "Order", 4))); a = await Act(f.Buyer, a, "Accept");
        var b = await Approved(f.Seller, await Create(f.Seller, Input(f.Rfq, contract, "Order", 6))); b = await Act(f.Buyer, b, "Accept");
        var ia = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, a, "Invoice", 4)), "Confirm"); var ib = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, b, "Invoice", 6)), "Confirm");
        var payment = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, ia, "Payment", 10000, [new() { InvoiceId = ia.Id, Amount = 4000 }, new() { InvoiceId = ib.Id, Amount = 6000 }])); await Act(f.Seller, payment, "Confirm");
        Assert.Equal(400, (await Market(s => s.CommissionAsync(admin, a.Id, default))).Charge); Assert.Equal(600, (await Market(s => s.CommissionAsync(admin, b.Id, default))).Charge);
    }
}
