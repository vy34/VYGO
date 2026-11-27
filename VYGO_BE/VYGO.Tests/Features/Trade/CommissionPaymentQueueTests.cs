using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    [Fact]
    public async Task CommissionSubmission_NotifiesEveryAdminOnce_AndAppearsInReviewQueue()
    {
        var f = await CommissionDue();
        var secondAdmin = await Admin();
        var bank = await TestCommissionBank(f.Admin);
        var input = new CommissionPaymentInput(Guid.NewGuid(), 500, "", bank.Version, [CommissionProof()]);
        var payment = await Market(s => s.SubmitCommissionPaymentAsync(f.Seller, f.Order.Id, input, default));
        await Market(s => s.SubmitCommissionPaymentAsync(f.Seller, f.Order.Id, input, default));
        foreach (var admin in new[] { f.Admin, secondAdmin })
        {
            var notices = await Ops(s => s.NoticesAsync(admin, null, default));
            var notice = Assert.Single(
                notices,
                n => n.DocumentId == f.Order.Id && n.Title.StartsWith("Yêu cầu xác nhận thanh toán hoa hồng")
            );
            Assert.Null(notice.ReadAt);
            var queue = await Market(s => s.PendingCommissionPaymentsAsync(admin, default));
            Assert.True(queue.PendingCount > 0);
        }
        foreach (var actor in new[] { f.Buyer, f.Seller })
        {
            var notices = await Ops(s => s.NoticesAsync(actor, null, default));
            Assert.DoesNotContain(notices, n => n.Title.StartsWith("Yêu cầu xác nhận thanh toán hoa hồng"));
            await Error(
                "MARKETPLACE_ADMIN_REQUIRED",
                () => Market(s => s.PendingCommissionPaymentsAsync(actor, default))
            );
        }
        Assert.Contains(
            await Market(s => s.CommissionPaymentsAsync(f.Admin, f.Order.Id, null, true, default)),
            p => p.Id == payment.Id
        );
        var before = await Market(s => s.PendingCommissionPaymentsAsync(f.Admin, default));
        await Market(s =>
            s.ReviewCommissionPaymentAsync(
                f.Admin,
                payment.Id,
                new() { RequestKey = Guid.NewGuid(), Reference = "QUEUE-" + Guid.NewGuid() },
                default
            )
        );
        var after = await Market(s => s.PendingCommissionPaymentsAsync(f.Admin, default));
        Assert.Equal(before.PendingCount - 1, after.PendingCount);
        Assert.DoesNotContain(after.Payments, p => p.Id == payment.Id);
    }

    [Fact]
    public async Task CommissionQueue_CountsAllPendingBeyondRegisterLimit_AndExcludesReviewedPayments()
    {
        var f = await CommissionDue();
        var before = await Market(s => s.PendingCommissionPaymentsAsync(f.Admin, default));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            for (var i = 0; i < 107; i++)
                db.Add(
                    new CommissionPayment
                    {
                        OrderId = f.Order.Id,
                        SellerId = f.Seller,
                        RequestKey = Guid.NewGuid(),
                        Fingerprint = Guid.NewGuid().ToString("N"),
                        Amount = 1,
                        Currency = "VND",
                        State =
                            i < 105 ? "Pending"
                            : i == 105 ? "Confirmed"
                            : "Rejected",
                        CreatedAt = DateTimeOffset.UtcNow.AddDays(-2).AddSeconds(i),
                    }
                );
            await db.SaveChangesAsync();
        }
        var queue = await Market(s => s.PendingCommissionPaymentsAsync(f.Admin, default));
        Assert.Equal(before.PendingCount + 105, queue.PendingCount);
        Assert.Equal(5, queue.Payments.Count);
        Assert.All(queue.Payments, p => Assert.Equal("Pending", p.State));
        Assert.True(
            queue.Payments.Select(p => p.CreatedAt).SequenceEqual(queue.Payments.Select(p => p.CreatedAt).Order())
        );
    }
}
