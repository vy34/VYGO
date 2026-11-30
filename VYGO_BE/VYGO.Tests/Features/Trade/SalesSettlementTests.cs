using VYGO.Api.Features.Trade.Contracts;
using Xunit;

namespace VYGO.Tests;

public sealed partial class SalesWorkflowTests
{
    private static SaveSalesRequest CashInput(
        Guid rfq,
        SalesDocumentResponse source,
        string kind,
        decimal amount,
        SalesAllocationInput[]? allocations = null
    ) =>
        new()
        {
            RequestKey = Guid.NewGuid(),
            RfqId = rfq,
            SourceId = source.Id,
            Kind = kind,
            Currency = source.Currency,
            PaidAmount = amount,
            ExternalReference = "BANK-RECONCILED-001",
            Issuer = "Company bank statement",
            Notes = "Confirmed settlement adjustment",
            Allocations = allocations ?? [],
        };

    private Task<SalesFlowResponse> Flow(Guid actor, Guid id) => Call(s => s.FlowAsync(actor, id, default));

    private Task<SalesDocumentResponse> Allocate(
        Guid actor,
        SalesDocumentResponse cash,
        params SalesAllocationInput[] allocations
    ) =>
        Call(s =>
            s.AllocateAsync(
                actor,
                cash.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = cash.Version,
                    Allocations = allocations,
                },
                default
            )
        );

    private Task<SalesDocumentResponse> Dispute(
        Guid actor,
        SalesDocumentResponse order,
        string action,
        Guid? caseId = null
    ) =>
        Call(s =>
            s.CaseAsync(
                actor,
                order.Id,
                new()
                {
                    RequestKey = Guid.NewGuid(),
                    ExpectedVersion = order.Version,
                    Action = action,
                    CaseId = caseId,
                    Message = "Resolve damaged shipment with documented return",
                },
                default
            )
        );

    private async Task<(
        SalesDocumentResponse Order,
        SalesDocumentResponse Receipt,
        SalesDocumentResponse Invoice
    )> Executed((Guid Seller, Guid Buyer, Guid Rfq) f, bool pay = false)
    {
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        var receipt = await LegacyReceipt(f.Buyer, Input(f.Rfq, delivery, "Receipt"));
        var invoice = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, delivery, "Invoice")), "Confirm");
        if (pay)
            await Act(
                f.Seller,
                await DeclaredPayment(f.Buyer, CashInput(f.Rfq, invoice, "Payment", invoice.Total)),
                "Confirm"
            );
        return (await Call(s => s.GetAsync(f.Seller, order.Id, default)), receipt, invoice);
    }

    [Fact]
    public async Task Completion_RequiresFulfillmentInspectionSettlement_AndFreshBilateralConsent()
    {
        var f = await Seed();
        var x = await Executed(f);
        Assert.Contains("OUTSTANDING_BALANCE", (await Flow(f.Seller, x.Order.Id)).CompletionBlockers);
        var e = await Assert.ThrowsAsync<TradeException>(() => Act(f.Seller, x.Order, "Finalize"));
        Assert.StartsWith("ORDER_NOT_READY:", e.Code);
        var payment = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, x.Invoice, "Payment", x.Invoice.Total));
        Assert.Equal(x.Invoice.Total, (await Flow(f.Seller, x.Order.Id)).Outstanding);
        var unconfirmed = await Assert.ThrowsAsync<TradeException>(() => Act(f.Seller, x.Order, "Finalize"));
        Assert.Contains("OUTSTANDING_BALANCE", unconfirmed.Code);
        await Act(f.Seller, payment, "Confirm");
        var flow = await Flow(f.Buyer, x.Order.Id);
        Assert.Empty(flow.CompletionBlockers);
        Assert.Equal(10, flow.Lines[0].Accepted);
        var order = await Act(f.Seller, x.Order, "Finalize");
        Assert.Null(order.CompletedAt);
        Assert.True((await Flow(f.Seller, order.Id)).CompletionConfirmedByMe);
        Assert.False((await Flow(f.Buyer, order.Id)).CompletionConfirmedByMe);
        order = await Act(f.Seller, order, "Finalize");
        Assert.Null(order.CompletedAt);
        Assert.Single(
            (await Call(s => s.GetAsync(f.Seller, order.Id, default))).Events,
            item => item.Action == "FinalizeConsent"
        );
        order = await Act(f.Buyer, await Call(s => s.GetAsync(f.Buyer, order.Id, default)), "Finalize");
        Assert.NotNull(order.CompletedAt);
        Assert.Equal("Closed", order.State);
        Assert.DoesNotContain("Reopen", order.AllowedActions);
        await Error("SALES_NOT_FOUND", () => Flow(Guid.NewGuid(), order.Id));
    }

    [Fact]
    public async Task Advance_IsCountedOnce_AndOneAllocationCanSettleMultipleInvoices()
    {
        var f = await Seed();
        var order = await Order(f);
        var advance = await CashWithEvidence(f.Buyer, CashInput(f.Rfq, order, "Advance", 10000));
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, advance, "Confirm"));
        advance = await Act(f.Seller, advance, "Confirm");
        Assert.Equal(10000, advance.Unallocated);
        var i1 = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice", 4)), "Confirm");
        var i2 = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice", 6)), "Confirm");
        var request = new AllocateSalesRequest
        {
            RequestKey = Guid.NewGuid(),
            ExpectedVersion = advance.Version,
            Allocations = [new() { InvoiceId = i1.Id, Amount = 4000 }, new() { InvoiceId = i2.Id, Amount = 6000 }],
        };
        advance = await Call(s => s.AllocateAsync(f.Seller, advance.Id, request, default));
        Assert.Equal(0, advance.Unallocated);
        Assert.Equal(
            advance.Version,
            (await Call(s => s.AllocateAsync(f.Seller, advance.Id, request, default))).Version
        );
        Assert.Equal(4000, (await Call(s => s.GetAsync(f.Buyer, i1.Id, default))).Paid);
        Assert.Equal(6000, (await Call(s => s.GetAsync(f.Buyer, i2.Id, default))).Paid);
        await Error(
            "ALLOCATION_EXCEEDS_PAYMENT",
            () => Allocate(f.Seller, advance, new SalesAllocationInput { InvoiceId = i1.Id, Amount = 1 })
        );
        await Error("PAYMENT_EXCEEDS_BALANCE", () => DeclaredPayment(f.Buyer, CashInput(f.Rfq, i1, "Payment", 1)));
    }

    [Fact]
    public async Task Payment_CanSpanInvoices_ButCannotCrossBuyers_AndDraftReservesBalance()
    {
        var f = await Seed();
        var order = await Order(f);
        var a = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice", 4)), "Confirm");
        var b = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice", 6)), "Confirm");
        var payment = await DeclaredPayment(
            f.Buyer,
            CashInput(
                f.Rfq,
                a,
                "Payment",
                10000,
                [new() { InvoiceId = a.Id, Amount = 4000 }, new() { InvoiceId = b.Id, Amount = 6000 }]
            )
        );
        Assert.Equal(0, (await Call(s => s.GetAsync(f.Buyer, a.Id, default))).Paid);
        await Error("PAYMENT_EXCEEDS_BALANCE", () => DeclaredPayment(f.Buyer, CashInput(f.Rfq, b, "Payment", 1)));
        payment = await Act(f.Seller, payment, "Confirm");
        Assert.Equal(2, payment.Allocations.Count);
        var other = await Seed();
        var otherOrder = await Order(other);
        var foreign = await Act(
            other.Seller,
            await Create(other.Seller, Input(other.Rfq, otherOrder, "Invoice")),
            "Confirm"
        );
        await Error(
            "ALLOCATION_INVOICE_INVALID",
            () =>
                DeclaredPayment(
                    f.Buyer,
                    CashInput(f.Rfq, a, "Payment", 10, [new() { InvoiceId = foreign.Id, Amount = 10 }])
                )
        );
    }

    [Fact]
    public async Task ReturnCreditRefund_PreserveOriginals_AndRefundRequiresBuyerConfirmation()
    {
        var f = await Seed();
        var x = await Executed(f, true);
        var payment = (await Flow(f.Seller, x.Order.Id)).Documents.Single(d => d.Kind == "Payment");
        var returned = await Create(f.Buyer, Input(f.Rfq, x.Receipt, "Return", 2));
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Buyer, returned, "Confirm"));
        returned = await Act(f.Seller, returned, "Confirm");
        Assert.Contains("OVERPAYMENT_REQUIRES_REFUND", (await Flow(f.Seller, x.Order.Id)).CompletionBlockers);
        var creditInput = new SaveSalesRequest
        {
            RfqId = f.Rfq,
            RequestKey = Guid.NewGuid(),
            SourceId = x.Invoice.Id,
            RelatedReturnId = returned.Id,
            Kind = "Credit",
            Notes = "Two tons returned",
            ExternalReference = "CREDIT-002",
            Issuer = "Original invoice issuer",
            Lines =
            [
                new()
                {
                    SourceLineId = x.Invoice.Lines[0].Id,
                    Name = "Coffee",
                    Unit = "tons",
                    Quantity = 2,
                    UnitPrice = 1000,
                    TaxTreatment = "NotDeclared",
                },
            ],
        };
        var credit = await Act(f.Seller, await Create(f.Seller, creditInput), "Confirm");
        Assert.Equal(2000, credit.Total);
        Assert.Contains("OVERPAYMENT_REQUIRES_REFUND", (await Flow(f.Seller, x.Order.Id)).CompletionBlockers);
        var refund = await CashWithEvidence(
            f.Seller,
            CashInput(f.Rfq, payment, "Refund", 2000, [new() { InvoiceId = x.Invoice.Id, Amount = 2000 }])
        );
        await Error("SALES_ACTION_FORBIDDEN", () => Act(f.Seller, refund, "Confirm"));
        Assert.Equal(10000, (await Call(s => s.GetAsync(f.Buyer, x.Invoice.Id, default))).Paid);
        refund = await Act(f.Buyer, refund, "Confirm");
        var invoice = await Call(s => s.GetAsync(f.Buyer, x.Invoice.Id, default));
        Assert.Equal(10000, invoice.Total);
        Assert.Equal(8000, invoice.Paid);
        Assert.Equal(2000, invoice.Credited);
        Assert.Equal(0, invoice.Outstanding);
        var flow = await Flow(f.Buyer, x.Order.Id);
        Assert.Empty(flow.CompletionBlockers);
        Assert.Equal(8, flow.Lines[0].Accepted);
        Assert.Equal(2, flow.Lines[0].Returned);
    }

    [Fact]
    public async Task Refund_UnallocatedDeposit_ReservesCash_AndCannotBeConfirmedBySeller()
    {
        var f = await Seed();
        var order = await Order(f);
        var advance = await Act(
            f.Seller,
            await CashWithEvidence(f.Seller, CashInput(f.Rfq, order, "Advance", 1000)),
            "Confirm"
        );
        var refund = await CashWithEvidence(f.Seller, CashInput(f.Rfq, advance, "Refund", 700));
        await Error(
            "REFUND_EXCEEDS_PAYMENT",
            () => CashWithEvidence(f.Seller, CashInput(f.Rfq, advance, "Refund", 400))
        );
        await Act(f.Buyer, refund, "Confirm");
        Assert.Equal(300, (await Call(s => s.GetAsync(f.Seller, advance.Id, default))).Unallocated);
    }

    [Fact]
    public async Task Dispute_RequiresCounterpartyResolution_AndCannotBeReleasedAsManualHold()
    {
        var f = await Seed();
        var order = await Order(f);
        order = await Dispute(f.Buyer, order, "Open");
        var c = (await Flow(f.Seller, order.Id)).Cases.Single();
        Assert.Equal("Open", c.State);
        await Error("CASE_RESOLUTION_REQUIRED", () => Act(f.Seller, order, "Release", hold: order.Holds.Single().Id));
        await Error("SOURCE_UNAVAILABLE", () => Create(f.Seller, Input(f.Rfq, order, "Delivery", 1)));
        await Call(s =>
            s.UploadAsync(
                f.Buyer,
                order.Id,
                "damage.pdf",
                "application/pdf",
                true,
                "%PDF-damage report"u8.ToArray(),
                default
            )
        );
        order = await Call(s => s.GetAsync(f.Seller, order.Id, default));
        order = await Dispute(f.Seller, order, "Propose", c.Id);
        await Error("CASE_COUNTERPARTY_REQUIRED", () => Dispute(f.Seller, order, "Accept", c.Id));
        order = await Dispute(f.Buyer, order, "Accept", c.Id);
        Assert.DoesNotContain(order.Holds, h => h.Active);
        Assert.Equal("Resolved", (await Flow(f.Buyer, order.Id)).Cases.Single().State);
    }

    [Fact]
    public async Task ShortClose_RecordsRemainingQuantity_AndLeavesReceiptInvoicePaymentObligations()
    {
        var f = await Seed();
        var order = await Order(f);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery", 4)), "Confirm");
        order = await Act(f.Seller, order, "Close");
        order = await Act(f.Buyer, order, "Close");
        Assert.Equal(6, order.Lines[0].ClosedQuantity);
        Assert.Null(order.CompletedAt);
        var pending = (await Flow(f.Buyer, order.Id)).CompletionBlockers;
        Assert.DoesNotContain("RECEIPT_OR_INSPECTION_PENDING", pending);
        Assert.DoesNotContain("INVOICE_QUANTITY_PENDING", pending);
        await LegacyReceipt(f.Buyer, Input(f.Rfq, delivery, "Receipt", 4));
        var invoice = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, delivery, "Invoice", 4)), "Confirm");
        await Act(
            f.Seller,
            await DeclaredPayment(f.Buyer, CashInput(f.Rfq, invoice, "Payment", invoice.Total)),
            "Confirm"
        );
        Assert.Empty((await Flow(f.Buyer, order.Id)).CompletionBlockers);
    }

    [Fact]
    public async Task Inspection_CompletesPendingQuality_WithoutEditingConfirmedReceipt()
    {
        var f = await Seed();
        var order = await Order(f);
        var invoice = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice")), "Confirm");
        var receipt = await LegacyReceipt(
            f.Buyer,
            new()
            {
                RfqId = f.Rfq,
                RequestKey = Guid.NewGuid(),
                Kind = "Receipt",
                SourceId = invoice.Id,
                Lines =
                [
                    new()
                    {
                        SourceLineId = invoice.Lines[0].Id,
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 10,
                        UnitPrice = 1000,
                        TaxTreatment = "NotDeclared",
                        AcceptedQuantity = 9,
                    },
                ],
            }
        );
        var inspect = await Create(
            f.Buyer,
            new()
            {
                RfqId = f.Rfq,
                RequestKey = Guid.NewGuid(),
                Kind = "Inspection",
                SourceId = receipt.Id,
                Lines =
                [
                    new()
                    {
                        SourceLineId = receipt.Lines[0].Id,
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 1,
                        AcceptedQuantity = 1,
                        UnitPrice = 1000,
                        TaxTreatment = "NotDeclared",
                    },
                ],
            }
        );
        inspect = await Act(f.Buyer, inspect, "Confirm");
        Assert.Equal(10, (await Flow(f.Buyer, order.Id)).Lines[0].Accepted);
        await Error(
            "SOURCE_QUANTITY_EXCEEDED",
            () =>
                Create(
                    f.Buyer,
                    new()
                    {
                        RfqId = f.Rfq,
                        RequestKey = Guid.NewGuid(),
                        Kind = "Inspection",
                        SourceId = receipt.Id,
                        Lines =
                        [
                            new()
                            {
                                SourceLineId = receipt.Lines[0].Id,
                                Name = "Coffee",
                                Unit = "tons",
                                Quantity = 1,
                                AcceptedQuantity = 1,
                                UnitPrice = 1000,
                                TaxTreatment = "NotDeclared",
                            },
                        ],
                    }
                )
        );
    }

    [Fact]
    public async Task PartialInvoices_PreserveDiscountTaxFees_AndFinalRoundingRemainder()
    {
        var f = await Seed();
        var q = await Create(
            f.Seller,
            new()
            {
                RfqId = f.Rfq,
                RequestKey = Guid.NewGuid(),
                ValidUntil = DateTimeOffset.UtcNow.AddDays(2),
                ShipByOn = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(14)),
                PaymentTerms = "Cash",
                Destination = "Warehouse",
                DocumentDiscount = 101,
                Fee = 11,
                FeeTaxRate = 10,
                Lines =
                [
                    new()
                    {
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 3,
                        UnitPrice = 1001,
                        TaxRate = 10,
                    },
                ],
            }
        );
        q = await Approved(f.Seller, q);
        q = await Act(f.Seller, q, "Publish");
        q = await Act(f.Buyer, q, "Accept");
        var o = await Create(
            f.Seller,
            new()
            {
                RfqId = f.Rfq,
                RequestKey = Guid.NewGuid(),
                Kind = "Order",
                SourceId = q.Id,
                ValidUntil = q.ValidUntil,
                PaymentTerms = q.PaymentTerms,
                Destination = q.Destination,
                DocumentDiscount = 101,
                Fee = 11,
                FeeTaxRate = 10,
                Lines =
                [
                    new()
                    {
                        SourceLineId = q.Lines[0].Id,
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 3,
                        UnitPrice = 1001,
                        TaxRate = 10,
                    },
                ],
            }
        );
        o = await Approved(f.Seller, o);
        o = await Act(f.Buyer, o, "Accept");
        var invoices = new List<SalesDocumentResponse>();
        for (var n = 0; n < 3; n++)
            invoices.Add(
                await Create(
                    f.Seller,
                    new()
                    {
                        RfqId = f.Rfq,
                        RequestKey = Guid.NewGuid(),
                        Kind = "Invoice",
                        SourceId = o.Id,
                        Lines =
                        [
                            new()
                            {
                                SourceLineId = o.Lines[0].Id,
                                Name = "Coffee",
                                Unit = "tons",
                                Quantity = 1,
                                UnitPrice = 1001,
                                TaxRate = 10,
                            },
                        ],
                    }
                )
            );
        Assert.Equal(o.Total, invoices.Sum(x => x.Total));
        Assert.Equal(o.Lines[0].Net, invoices.Sum(x => x.Lines[0].Net));
        Assert.Equal(o.Lines[0].Tax, invoices.Sum(x => x.Lines[0].Tax));
        Assert.Equal(o.Fee, invoices.Sum(x => x.Fee));
    }

    [Fact]
    public async Task SameBankReference_CannotBeConfirmedTwiceWithDifferentCommandKeys()
    {
        var f = await Seed();
        var x = await Executed(f);
        var one = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, x.Invoice, "Payment", 100));
        var two = await DeclaredPayment(f.Buyer, CashInput(f.Rfq, x.Invoice, "Payment", 100));
        await Act(f.Seller, one, "Confirm");
        await Error("EXTERNAL_REFERENCE_ALREADY_RECORDED", () => Act(f.Seller, two, "Confirm"));
        Assert.Equal(100, (await Call(s => s.GetAsync(f.Buyer, x.Invoice.Id, default))).Paid);
    }

    [Fact]
    public async Task ConcurrentAllocations_CannotSpendSameDepositTwice()
    {
        var f = await Seed();
        var order = await Order(f);
        var a = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice", 4)), "Confirm");
        var b = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice", 6)), "Confirm");
        var advance = await Act(
            f.Seller,
            await CashWithEvidence(f.Seller, CashInput(f.Rfq, order, "Advance", 1000)),
            "Confirm"
        );
        async Task<bool> Try(Guid invoice)
        {
            try
            {
                await Allocate(f.Seller, advance, new SalesAllocationInput { InvoiceId = invoice, Amount = 1000 });
                return true;
            }
            catch (TradeException e)
            {
                Assert.Equal("REQUEST_CHANGED", e.Code);
                return false;
            }
        }
        Assert.Single(await Task.WhenAll(Try(a.Id), Try(b.Id)), x => x);
        Assert.Equal(0, (await Call(s => s.GetAsync(f.Buyer, advance.Id, default))).Unallocated);
    }

    [Fact]
    public async Task ForeignQuotation_AllowsSameCurrencyTradeWithoutFx_AndPreservesOptionalRateInRevision()
    {
        var f = await Seed();
        SaveSalesRequest Foreign(SalesDocumentResponse? saved = null, decimal? rate = null) =>
            new()
            {
                RequestKey = Guid.NewGuid(),
                ExpectedVersion = saved?.Version ?? "",
                RfqId = f.Rfq,
                Currency = "USD",
                Market = "International",
                ValidUntil = DateTimeOffset.UtcNow.AddDays(3),
                ShipByOn = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(14)),
                PaymentTerms = "On receipt",
                Destination = "Hamburg",
                ExchangeRate = rate,
                ExchangeRateDate = rate == null ? null : DateOnly.FromDateTime(DateTime.UtcNow),
                ExchangeRateSource = rate == null ? "" : "Contract agreed bank reference",
                Lines =
                [
                    new()
                    {
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 10,
                        UnitPrice = 1000,
                        TaxTreatment = "NotDeclared",
                    },
                ],
            };
        var quote = await Create(f.Seller, Foreign());
        Assert.Null(quote.ExchangeRate);
        Assert.Equal("Draft", quote.State);
        quote = await Call(s => s.SaveAsync(f.Seller, quote.Id, Foreign(quote, 25000), default));
        quote = await Approved(f.Seller, quote);
        quote = await Act(f.Seller, quote, "Publish");
        quote = await Act(f.Seller, quote, "Revise");
        Assert.Equal(25000, quote.ExchangeRate);
        Assert.NotNull(quote.ExchangeRateDate);
    }

    [Fact]
    public async Task InvoiceBeforeDelivery_DoesNotCountAsShipment_AndCannotBeInvoicedTwiceAcrossRoutes()
    {
        var f = await Seed();
        var order = await Order(f);
        var invoice = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice")), "Confirm");
        Assert.Equal(0, (await Flow(f.Buyer, order.Id)).Lines[0].Shipped);
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery")), "Confirm");
        await Error("SOURCE_UNAVAILABLE", () => Create(f.Buyer, Input(f.Rfq, invoice, "Receipt")));
        await LegacyReceipt(f.Buyer, Input(f.Rfq, delivery, "Receipt"));
        await Error("INVOICE_EXCEEDS_BALANCE", () => Create(f.Seller, Input(f.Rfq, delivery, "Invoice")));
        await Act(
            f.Seller,
            await DeclaredPayment(f.Buyer, CashInput(f.Rfq, invoice, "Payment", invoice.Total)),
            "Confirm"
        );
        var flow = await Flow(f.Buyer, order.Id);
        Assert.Equal(10, flow.Lines[0].Shipped);
        Assert.Equal(10, flow.Lines[0].Invoiced);
        Assert.Empty(flow.CompletionBlockers);
    }

    [Fact]
    public async Task InvoicedUnshippedRemainder_CanBeCreditedAfterBilateralShortClosure()
    {
        var f = await Seed();
        var order = await Order(f);
        var invoice = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice")), "Confirm");
        var delivery = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Delivery", 3)), "Confirm");
        await LegacyReceipt(f.Buyer, Input(f.Rfq, delivery, "Receipt", 3));
        order = await Act(f.Seller, order, "Close");
        order = await Act(f.Buyer, order, "Close");
        Assert.Equal(7, order.Lines[0].ClosedQuantity);
        var credit = await Create(
            f.Seller,
            new()
            {
                RfqId = f.Rfq,
                RequestKey = Guid.NewGuid(),
                Kind = "Credit",
                SourceId = invoice.Id,
                ExternalReference = "CANCEL-UNSHIPPED-001",
                Issuer = "Original issuer",
                Notes = "Agreed cancellation of seven unshipped tons",
                Lines =
                [
                    new()
                    {
                        SourceLineId = invoice.Lines[0].Id,
                        Name = "Coffee",
                        Unit = "tons",
                        Quantity = 7,
                        UnitPrice = 1000,
                        TaxTreatment = "NotDeclared",
                    },
                ],
            }
        );
        credit = await Act(f.Seller, credit, "Confirm");
        Assert.Equal(7000, credit.Total);
        await Error("CLOSED_QUANTITY_ALREADY_CREDITED", () => Act(f.Seller, order, "Reopen"));
        await Act(f.Seller, await DeclaredPayment(f.Buyer, CashInput(f.Rfq, invoice, "Payment", 3000)), "Confirm");
        var flow = await Flow(f.Buyer, order.Id);
        Assert.Empty(flow.CompletionBlockers);
        Assert.Equal(3, flow.Lines[0].Invoiced);
        Assert.Equal(7000, flow.Credited);
    }

    [Fact]
    public async Task RefundingAllocatedDeposit_DoesNotConsumeTheStillUnallocatedRemainder()
    {
        var f = await Seed();
        var order = await Order(f);
        var a = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice", 4)), "Confirm");
        var b = await Act(f.Seller, await Create(f.Seller, Input(f.Rfq, order, "Invoice", 6)), "Confirm");
        var advance = await Act(
            f.Seller,
            await CashWithEvidence(f.Seller, CashInput(f.Rfq, order, "Advance", 10000)),
            "Confirm"
        );
        advance = await Allocate(f.Seller, advance, new SalesAllocationInput { InvoiceId = a.Id, Amount = 4000 });
        var refund = await CashWithEvidence(
            f.Seller,
            CashInput(f.Rfq, advance, "Refund", 2000, [new() { InvoiceId = a.Id, Amount = 2000 }])
        );
        await Act(f.Buyer, refund, "Confirm");
        advance = await Call(s => s.GetAsync(f.Seller, advance.Id, default));
        Assert.Equal(6000, advance.Unallocated);
        advance = await Allocate(f.Seller, advance, new SalesAllocationInput { InvoiceId = b.Id, Amount = 6000 });
        Assert.Equal(0, advance.Unallocated);
        Assert.Equal(2000, (await Call(s => s.GetAsync(f.Buyer, a.Id, default))).Paid);
        Assert.Equal(6000, (await Call(s => s.GetAsync(f.Buyer, b.Id, default))).Paid);
    }

    [Fact]
    public async Task FullyRefundedDeposit_ReleasesAdvanceBudgetWithoutReusingItsBankReference()
    {
        var f = await Seed();
        var order = await Order(f);
        var advance = await Act(
            f.Seller,
            await CashWithEvidence(f.Seller, CashInput(f.Rfq, order, "Advance", 10000)),
            "Confirm"
        );
        var refund = await CashWithEvidence(f.Seller, CashInput(f.Rfq, advance, "Refund", 10000));
        await Act(f.Buyer, refund, "Confirm");
        var next = await CashWithEvidence(
            f.Seller,
            new()
            {
                RequestKey = Guid.NewGuid(),
                RfqId = f.Rfq,
                SourceId = order.Id,
                Kind = "Advance",
                PaidAmount = 10000,
                Issuer = "Company bank statement",
                ExternalReference = "NEW-BANK-TRANSFER-002",
            }
        );
        next = await Act(f.Seller, next, "Confirm");
        Assert.Equal(10000, next.Unallocated);
    }

    [Fact]
    public async Task CompletionAfterCancelledAdjustment_RequiresFreshConsentFromBothParties()
    {
        var f = await Seed();
        var x = await Executed(f, true);
        var order = await Act(f.Seller, x.Order, "Finalize");
        order = await Act(f.Buyer, order, "Finalize");
        Assert.NotNull(order.CompletedAt);
        var returned = await Create(f.Buyer, Input(f.Rfq, x.Receipt, "Return", 1));
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        Assert.Null(order.CompletedAt);
        await Act(f.Buyer, returned, "Cancel");
        order = await Call(s => s.GetAsync(f.Buyer, order.Id, default));
        order = await Act(f.Buyer, order, "Finalize");
        Assert.Null(order.CompletedAt);
        order = await Act(f.Seller, order, "Finalize");
        Assert.NotNull(order.CompletedAt);
    }
}
