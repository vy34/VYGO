using VYGO.Api.Features.Trade.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private static CommissionProofInput CommissionProof() =>
        new("transfer.pdf", "application/pdf", "%PDF-1.4 commission transfer"u8.ToArray());

    private async Task<(Guid Seller, Guid Buyer, Guid Admin, SalesDocumentResponse Order)> CommissionDue(
        bool completed = true
    )
    {
        var f = await Seed();
        var admin = await Admin();
        await Policy(admin, f.Seller, 5);
        var order = await Order(f);
        var payment = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, order, "Payment", 10000));
        await Act(f.Seller, payment, "Confirm");
        if (completed)
            order = await GoodsCompletedWithCommission(f.Seller, f.Buyer, order);
        return (f.Seller, f.Buyer, admin, order);
    }

    private Task<CommissionBankResponse> SetCommissionBank(
        Guid admin,
        string version = "",
        string number = "123456789"
    ) =>
        Market(s =>
            s.SaveCommissionBankAsync(
                admin,
                "VND",
                new()
                {
                    BankName = "VYGO test bank",
                    AccountNumber = number,
                    AccountHolder = "VYGO TEST",
                    ExpectedVersion = version,
                },
                default
            )
        );

    private async Task<CommissionBankResponse> TestCommissionBank(Guid admin)
    {
        var bank = await Market(s => s.CommissionBankAsync(admin, "VND", default));
        return await SetCommissionBank(admin, bank?.Version ?? "");
    }

    [Fact]
    public async Task CommissionPayment_SellerSubmitsProof_AdminConfirmsExactlyOnce_WithoutChangingGoodsMoney()
    {
        var f = await CommissionDue();
        var bank = await TestCommissionBank(f.Admin);
        await Error("MARKETPLACE_ADMIN_REQUIRED", () => SetCommissionBank(f.Seller));
        var input = new CommissionPaymentInput(
            Guid.NewGuid(),
            300,
            "TX-" + Guid.NewGuid(),
            bank.Version,
            [CommissionProof()]
        );
        await Error(
            "SALES_NOT_FOUND",
            () => Market(s => s.SubmitCommissionPaymentAsync(f.Buyer, f.Order.Id, input, default))
        );
        var payment = await Market(s => s.SubmitCommissionPaymentAsync(f.Seller, f.Order.Id, input, default));
        Assert.Equal("Pending", payment.State);
        Assert.Equal(300, payment.Amount);
        Assert.Single(payment.Files);
        Assert.Equal(
            payment.Id,
            (await Market(s => s.SubmitCommissionPaymentAsync(f.Seller, f.Order.Id, input, default))).Id
        );
        Assert.Equal(500, (await Market(s => s.CommissionAsync(f.Seller, f.Order.Id, default))).Outstanding);
        await Error(
            "REQUEST_KEY_REUSED",
            () =>
                Market(s => s.SubmitCommissionPaymentAsync(f.Seller, f.Order.Id, input with { Amount = 200 }, default))
        );
        await Error(
            "COMMISSION_PAYMENT_PENDING",
            () =>
                Market(s =>
                    s.SubmitCommissionPaymentAsync(
                        f.Seller,
                        f.Order.Id,
                        input with
                        {
                            RequestKey = Guid.NewGuid(),
                        },
                        default
                    )
                )
        );
        await Error(
            "SALES_FORBIDDEN",
            () => Market(s => s.CommissionPaymentsAsync(f.Buyer, f.Order.Id, null, false, default))
        );
    }

    [Fact]
    public async Task CommissionPayment_ProofWithoutDeclaredReference_CanBeSubmittedAndReviewed()
    {
        var f = await CommissionDue();
        var bank = await TestCommissionBank(f.Admin);
        var input = new CommissionPaymentInput(Guid.NewGuid(), 500, "", bank.Version, [CommissionProof()]);
        var payment = await Market(s => s.SubmitCommissionPaymentAsync(f.Seller, f.Order.Id, input, default));
        Assert.Equal("", payment.Reference);
        Assert.Equal("Pending", payment.State);
        Assert.Single(payment.Files);
        Assert.Equal(
            payment.Id,
            (await Market(s => s.SubmitCommissionPaymentAsync(f.Seller, f.Order.Id, input, default))).Id
        );
        Assert.Equal(500, (await Market(s => s.CommissionAsync(f.Seller, f.Order.Id, default))).Outstanding);
        await Error(
            "EXTERNAL_REFERENCE_REQUIRED",
            () =>
                Market(s =>
                    s.ReviewCommissionPaymentAsync(
                        f.Admin,
                        payment.Id,
                        new() { RequestKey = Guid.NewGuid(), Action = "Confirm" },
                        default
                    )
                )
        );
        var confirmed = await Market(s =>
            s.ReviewCommissionPaymentAsync(
                f.Admin,
                payment.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    Reference = "RECEIVED-" + Guid.NewGuid(),
                    Action = "Confirm",
                },
                default
            )
        );
        Assert.Equal("Confirmed", confirmed.State);
        Assert.Equal(0, (await Market(s => s.CommissionAsync(f.Seller, f.Order.Id, default))).Outstanding);
    }

    [Fact]
    public async Task CommissionPayment_ReviewEnforcesRoles_Ownership_ImmutableEvidenceAndIdempotency()
    {
        var f = await CommissionDue();
        var bank = await TestCommissionBank(f.Admin);
        var payment = await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                f.Order.Id,
                new(Guid.NewGuid(), 500, "DECLARED-" + Guid.NewGuid(), bank.Version, [CommissionProof()]),
                default
            )
        );
        var other = await Seed();
        Assert.Empty(await Market(s => s.CommissionPaymentsAsync(other.Seller, f.Order.Id, null, false, default)));
        await Error(
            "MARKETPLACE_ADMIN_REQUIRED",
            () => Market(s => s.CommissionProofAsync(other.Seller, payment.Id, payment.Files[0].Id, default))
        );
        await Error(
            "MARKETPLACE_ADMIN_REQUIRED",
            () => Market(s => s.CommissionProofAsync(f.Buyer, payment.Id, payment.Files[0].Id, default))
        );
        Assert.Equal(
            CommissionProof().Content,
            (await Market(s => s.CommissionProofAsync(f.Admin, payment.Id, payment.Files[0].Id, default))).Content
        );
        var review = new CommissionPaymentReview
        {
            RequestKey = Guid.NewGuid(),
            Reference = "RECEIVED-" + Guid.NewGuid(),
            Action = "Confirm",
        };
        await Error(
            "MARKETPLACE_ADMIN_REQUIRED",
            () => Market(s => s.ReviewCommissionPaymentAsync(f.Seller, payment.Id, review, default))
        );
        await Market(s => s.ReviewCommissionPaymentAsync(f.Admin, payment.Id, review, default));
        Assert.Equal(
            "Confirmed",
            (await Market(s => s.ReviewCommissionPaymentAsync(f.Admin, payment.Id, review, default))).State
        );
        await Error(
            "COMMISSION_PAYMENT_REVIEWED",
            () =>
                Market(s =>
                    s.ReviewCommissionPaymentAsync(
                        f.Admin,
                        payment.Id,
                        new() { RequestKey = Guid.NewGuid(), Reference = review.Reference },
                        default
                    )
                )
        );
        var fee = await Market(s => s.CommissionAsync(f.Seller, f.Order.Id, default));
        Assert.Equal(0, fee.Outstanding);
        Assert.Equal(500, fee.Paid);
        Assert.Single(fee.Receipts);
        Assert.Equal(10000, (await Call(s => s.GetAsync(f.Buyer, f.Order.Id, default))).Money!.NetReceived);
    }

    [Fact]
    public async Task CommissionPayment_RejectRequiresReason_AllowsResubmission_BankChangesInvalidateOldForm()
    {
        var f = await CommissionDue();
        var bank = await TestCommissionBank(f.Admin);
        var input = new CommissionPaymentInput(
            Guid.NewGuid(),
            500,
            "TX-" + Guid.NewGuid(),
            bank.Version,
            [CommissionProof()]
        );
        await Error(
            "PAYMENT_EVIDENCE_REQUIRED",
            () => Market(s => s.SubmitCommissionPaymentAsync(f.Seller, f.Order.Id, input with { Files = [] }, default))
        );
        await Error(
            "FILE_INVALID",
            () =>
                Market(s =>
                    s.SubmitCommissionPaymentAsync(
                        f.Seller,
                        f.Order.Id,
                        input with
                        {
                            Files = [new("fake.png", "image/png", "Not an image"u8.ToArray())],
                        },
                        default
                    )
                )
        );
        await Error(
            "COMMISSION_RECEIPT_EXCEEDS_DUE",
            () =>
                Market(s => s.SubmitCommissionPaymentAsync(f.Seller, f.Order.Id, input with { Amount = 501 }, default))
        );
        var updated = await SetCommissionBank(f.Admin, bank.Version, "987654321");
        await Error(
            "COMMISSION_BANK_CHANGED",
            () => Market(s => s.SubmitCommissionPaymentAsync(f.Seller, f.Order.Id, input, default))
        );
        var payment = await Market(s =>
            s.SubmitCommissionPaymentAsync(f.Seller, f.Order.Id, input with { BankVersion = updated.Version }, default)
        );
        await Error(
            "REASON_REQUIRED",
            () =>
                Market(s =>
                    s.ReviewCommissionPaymentAsync(
                        f.Admin,
                        payment.Id,
                        new() { RequestKey = Guid.NewGuid(), Action = "Reject" },
                        default
                    )
                )
        );
        await Market(s =>
            s.ReviewCommissionPaymentAsync(
                f.Admin,
                payment.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    Action = "Reject",
                    Note = "Không thấy giao dịch trong sao kê",
                },
                default
            )
        );
        Assert.Equal(500, (await Market(s => s.CommissionAsync(f.Seller, f.Order.Id, default))).Outstanding);
        var next = await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                f.Order.Id,
                input with
                {
                    BankVersion = updated.Version,
                    RequestKey = Guid.NewGuid(),
                },
                default
            )
        );
        Assert.NotEqual(payment.Id, next.Id);
    }

    [Fact]
    public async Task CommissionPayment_ReviewIsBlockedWhenRefundReopensOrder()
    {
        var f = await CommissionDue();
        var bank = await TestCommissionBank(f.Admin);
        var payment = await Market(s =>
            s.SubmitCommissionPaymentAsync(
                f.Seller,
                f.Order.Id,
                new(Guid.NewGuid(), 500, "TX-" + Guid.NewGuid(), bank.Version, [CommissionProof()]),
                default
            )
        );
        var cash = (await Flow(f.Buyer, f.Order.Id)).Documents.Single(d => d.Kind == "Payment");
        var refund = await CashWithEvidence(f.Seller, CashInput(f.Order.RfqId, cash, "Refund", 2000));
        await Act(f.Buyer, refund, "Confirm");
        await Error(
            "COMMISSION_ORDER_NOT_COMPLETED",
            () =>
                Market(s =>
                    s.ReviewCommissionPaymentAsync(
                        f.Admin,
                        payment.Id,
                        new() { RequestKey = Guid.NewGuid(), Reference = "RX-" + Guid.NewGuid() },
                        default
                    )
                )
        );
        Assert.Equal(0, (await Market(s => s.CommissionAsync(f.Seller, f.Order.Id, default))).Outstanding);
        Assert.Equal(
            "Pending",
            Assert.Single(await Market(s => s.CommissionPaymentsAsync(f.Admin, f.Order.Id, null, true, default))).State
        );
    }
}
