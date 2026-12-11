using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Suppliers.Services;

public static partial class MarketplaceTradeSeeder
{
    private static void Order(
        VygoDbContext db,
        Random random,
        Numbers numbers,
        Buyer buyer,
        Seller seller,
        List<Line> lines,
        DateTimeOffset rfqAt,
        DateTimeOffset now,
        MarketplaceCommissionPolicy policy,
        Guid admin,
        ref long rfqNumber,
        ref int feeReference,
        Result result
    )
    {
        var org = seller.Owner;
        var profile = seller.Profile;
        var buyerName = buyer.Entry.Name;
        var destination = Cut(buyer.Entry.Address, 500);
        var buyerEmail = MarketplaceSeeder.BuyerEmail(buyer.Entry.TaxId);
        var terms = PickTerms(random, buyer.Entry);
        var quoteAt = rfqAt.AddHours(4 + random.Next(44));
        var orderAt = quoteAt.AddHours(6 + random.Next(66));
        if (orderAt >= now)
            orderAt = now.AddMinutes(-30);
        if (quoteAt >= orderAt)
            quoteAt = orderAt.AddMinutes(-20);
        if (rfqAt >= quoteAt)
            rfqAt = quoteAt.AddMinutes(-40);
        var confirmAt = orderAt.AddHours(1 + random.Next(23));
        var leadDays = 2 + random.Next(9);
        var deliveryAt = Business(confirmAt.AddDays(leadDays));
        var receiptAt = deliveryAt.AddHours(4 + random.Next(40));
        var depositAt = confirmAt.AddHours(3 + random.Next(60));
        var balanceAt = terms.Prepaid ? depositAt : receiptAt.AddDays(Math.Max(1, terms.BalanceDays - random.Next(10)));
        var completedAt = (balanceAt > receiptAt ? balanceAt : receiptAt).AddHours(1 + random.Next(20));

        var roll = random.NextDouble();
        var age = now - orderAt;
        var state =
            age.TotalDays > 3 && roll < 0.05 ? "Cancelled"
            : age.TotalDays > 3 && roll < 0.085 ? "Declined"
            : confirmAt >= now ? "AwaitingSeller"
            : completedAt >= now ? "Accepted"
            : "Closed";

        // RFQ, as the buyer submits it.
        var subject = Cut($"Đơn mua {lines[0].Product.NameVi} – {rfqAt.ToOffset(TimeSpan.FromHours(7)):MM/yyyy}", 200);
        var items = lines.Select(l => new
        {
            ProductId = l.Product.Id,
            Name = l.Product.NameVi,
            Unit = l.Product.Unit,
            Quantity = l.Quantity,
            Specifications = Cut(l.Product.Packaging, 300),
        });
        var rfqTerms = new
        {
            Market = "Domestic",
            Currency = "VND",
            Destination = destination,
            DeliveryMethod = "",
            NeededOn = (DateOnly?)null,
            ResponseDeadline = (DateTimeOffset?)null,
            PaymentTerms = "",
            Packaging = "",
            SampleRequirements = "",
            Incoterm = "",
            IncotermPlace = "",
            ContactName = "Phòng Thu mua",
            ContactEmail = buyerEmail,
        };
        var message = "Đề nghị báo giá và giao hàng theo kế hoạch mua hàng định kỳ.";
        var rfq = new Rfq
        {
            BuyerId = buyer.Id,
            SellerProfileId = profile.Id,
            RequestKey = Guid.NewGuid(),
            BuyerName = buyerName,
            SellerName = profile.DisplayName,
            Subject = subject,
            Kind = "Quotation",
            Message = message,
            ItemsJson = JsonSerializer.Serialize(items),
            TermsJson = JsonSerializer.Serialize(rfqTerms),
            Number = (rfqNumber++).ToString(CultureInfo.InvariantCulture),
            SubmittedAt = rfqAt,
            Status = "Open",
            CreatedAt = rfqAt,
            UpdatedAt = rfqAt,
        };
        rfq.RequestFingerprint = Convert.ToHexString(
            SHA256.HashData(Encoding.UTF8.GetBytes(rfq.RequestKey + rfq.ItemsJson))
        );
        rfq.Events.Add(RfqEvent(rfq, buyer.Id, "SaveDraft", "", rfqAt));
        rfq.Events.Add(RfqEvent(rfq, buyer.Id, "Submit", "Đã kiểm tra và gửi yêu cầu báo giá.", rfqAt));
        db.Rfqs.Add(rfq);
        db.Add(
            new RfqSnapshot
            {
                RfqId = rfq.Id,
                Revision = 1,
                Subject = rfq.Subject,
                Message = rfq.Message,
                ItemsJson = rfq.ItemsJson,
                TermsJson = rfq.TermsJson,
                PublishedAt = rfqAt,
            }
        );

        // Quotation (accepted when the buyer places the order).
        var schedule = JsonSerializer.Serialize(new { TimeZoneId = Zone, Lines = terms.Schedule });
        var quote = Document("Quotation", numbers.Take(org, "Quotation"), quoteAt);
        quote.State = "Accepted";
        quote.ValidUntil = quoteAt.AddDays(7);
        quote.PaymentScheduleJson = schedule;
        quote.DeliveryLeadDays = leadDays;
        quote.Notes =
            $"Kính gửi {buyerName},\nCảm ơn Quý khách đã gửi yêu cầu báo giá. Chúng tôi xin gửi báo giá chi tiết như bên dưới.";
        var quoteLines = lines.Select((l, i) => SalesLine(quote, l, i, null)).ToList();
        quote.Lines.AddRange(quoteLines);
        quote.Total = quoteLines.Sum(l => l.Total);
        quote.PublicationJson = JsonSerializer.Serialize(
            new
            {
                quote.Number,
                quote.Revision,
                quote.BuyerName,
                quote.SellerName,
                quote.Currency,
                quote.ValidUntil,
                EffectiveFrom = (DateOnly?)null,
                EffectiveUntil = (DateOnly?)null,
                quote.Destination,
                quote.PaymentTerms,
                PaymentScheduleTerms = new { TimeZoneId = Zone, Lines = terms.Schedule },
                quote.DeliveryMethod,
                quote.DeliveryMode,
                QuotedDeliveryOn = (DateOnly?)null,
                DeliveryLeadDays = (int?)leadDays,
                quote.LimitOrderQuantity,
                quote.Incoterm,
                quote.IncotermPlace,
                quote.Packaging,
                quote.Notes,
                quote.Total,
                Lines = quoteLines.Select(l => new
                {
                    l.Name,
                    l.Unit,
                    l.Quantity,
                    l.Specifications,
                    l.UnitPrice,
                    l.Discount,
                    l.TaxCode,
                    l.TaxTreatment,
                    l.TaxRate,
                    l.Tax,
                    l.Total,
                }),
            }
        );
        quote.Events.Add(Event(quote, org, "Create", quoteAt));
        quote.Events.Add(Event(quote, org, "SendQuote", quoteAt.AddMinutes(5)));
        quote.Events.Add(Event(quote, buyer.Id, "Accept", orderAt));
        db.Add(quote);

        // Order placed by the buyer from the quotation.
        var order = Document("Order", numbers.Take(org, "Order"), orderAt);
        order.SourceId = quote.Id;
        order.BuyerPlacedOrder = true;
        order.PaymentScheduleJson = schedule;
        order.DeliveryLeadDays = leadDays;
        order.ShipByOn = DateOnly.FromDateTime(deliveryAt.UtcDateTime);
        order.RequestedDeliveryOn = order.ShipByOn;
        var orderLines = lines.Select((l, i) => SalesLine(order, l, i, quoteLines[i].Id)).ToList();
        order.Lines.AddRange(orderLines);
        order.Total = orderLines.Sum(l => l.Total);
        order.Events.Add(Event(order, buyer.Id, "Create", orderAt));
        order.Events.Add(Event(order, buyer.Id, "PlaceOrder", orderAt.AddMinutes(2)));
        order.State = state;
        db.Add(order);
        db.Add(
            new SalesSourceLink
            {
                DocumentId = order.Id,
                SourceId = quote.Id,
                DirectQuotationRootId = quote.Id,
            }
        );
        result.Orders++;
        result.Documents += 2;

        if (state is "Cancelled" or "Declined")
        {
            var endedAt = orderAt.AddHours(2 + random.Next(40));
            if (state == "Cancelled")
            {
                order.Events.Add(Event(order, buyer.Id, "Cancel", endedAt, "Người mua điều chỉnh kế hoạch mua hàng."));
                result.Cancelled++;
            }
            else
            {
                order.Events.Add(Event(order, org, "Decline", endedAt, "Không đáp ứng được lịch giao trong kỳ này."));
                result.Declined++;
            }
            order.UpdatedAt = endedAt;
            return;
        }
        if (state == "AwaitingSeller")
        {
            result.InProgress++;
            return;
        }

        order.Events.Add(Event(order, org, "ConfirmOrder", confirmAt));
        order.UpdatedAt = confirmAt;
        var account = new MarketplaceCommissionAccount
        {
            OrderId = order.Id,
            PolicyId = policy.Id,
            Rate = policy.Rate,
            UpdatedAt = confirmAt,
        };
        db.Add(account);

        // Payments: deposit (if any) after confirmation, balance per the agreed terms.
        var installments = terms.Schedule.Length;
        var deposit = terms.DepositShare > 0 ? Math.Round(order.Total * terms.DepositShare, 0) : 0;
        var payments = new List<(DateTimeOffset At, decimal Amount, int Index)>();
        if (terms.Prepaid)
            payments.Add((depositAt, order.Total, 0));
        else
        {
            if (deposit > 0)
                payments.Add((depositAt, deposit, 0));
            payments.Add((balanceAt, order.Total - deposit, installments - 1));
        }
        foreach (var (paidAt, amount, index) in payments.Where(p => p.At < now))
        {
            var payment = Document("Payment", numbers.Take(org, "Payment"), paidAt);
            payment.SourceId = order.Id;
            payment.RootId = order.Id;
            payment.State = "Confirmed";
            payment.Total = 0;
            payment.PaidAmount = amount;
            payment.PaymentDate = DateOnly.FromDateTime(paidAt.ToOffset(TimeSpan.FromHours(7)).DateTime);
            payment.PaymentApplicationsJson = JsonSerializer.Serialize(
                new[] { new { InstallmentKey = InstallmentKey(terms.Schedule[index]), Amount = amount } }
            );
            payment.Issuer = "Chuyển khoản ngân hàng (demo)";
            payment.ExternalReference = $"DEMO-{order.Number}-{index + 1}-{org.ToString("N")[..6].ToUpperInvariant()}";
            payment.Events.Add(Event(payment, org, "Create", paidAt));
            payment.Events.Add(Event(payment, org, "Confirm", paidAt.AddMinutes(3)));
            db.Add(payment);
            order.Events.Add(
                Event(
                    order,
                    org,
                    "BankPaymentReceived",
                    paidAt,
                    $"{payment.Number} · {amount.ToString("0", CultureInfo.InvariantCulture)} VND"
                )
            );
            result.Documents++;
        }

        // Delivery and the buyer's goods receipt.
        if (deliveryAt < now)
        {
            var delivery = Document("Delivery", numbers.Take(org, "Delivery"), deliveryAt);
            delivery.SourceId = order.Id;
            delivery.State = "Confirmed";
            delivery.DeliveryMode = null;
            var deliveryLines = orderLines.Select((l, i) => Copy(delivery, l, i, accepted: 0)).ToList();
            delivery.Lines.AddRange(deliveryLines);
            delivery.Total = order.Total;
            delivery.Events.Add(Event(delivery, org, "Create", deliveryAt));
            delivery.Events.Add(Event(delivery, org, "Confirm", deliveryAt.AddMinutes(10)));
            db.Add(delivery);
            result.Documents++;
            if (receiptAt < now)
            {
                var receivedOn = DateOnly.FromDateTime(receiptAt.ToOffset(TimeSpan.FromHours(7)).DateTime);
                delivery.GoodsReceivedOn = receivedOn;
                var receipt = Document("Receipt", numbers.Take(org, "Receipt"), receiptAt);
                receipt.SourceId = delivery.Id;
                receipt.State = "Confirmed";
                receipt.DeliveryMode = null;
                receipt.GoodsReceivedOn = receivedOn;
                receipt.Lines.AddRange(deliveryLines.Select((l, i) => Copy(receipt, l, i, accepted: l.Quantity)));
                receipt.Total = order.Total;
                receipt.Events.Add(Event(receipt, buyer.Id, "Create", receiptAt));
                receipt.Events.Add(Event(receipt, buyer.Id, "Confirm", receiptAt.AddMinutes(5)));
                db.Add(receipt);
                order.Events.Add(
                    Event(order, buyer.Id, "GoodsReceiptRecorded", receiptAt, delivery.Number, internalOnly: true)
                );
                order.Events.Add(
                    Event(order, buyer.Id, "FullReceiptMilestone", receiptAt, receivedOn.ToString("yyyy-MM-dd"))
                );
                result.Documents++;
            }
        }

        if (state == "Accepted")
        {
            result.InProgress++;
            return;
        }

        // Completed: both sides finalized, commission charged on the collected amount.
        order.CompletedAt = completedAt;
        order.UpdatedAt = completedAt;
        foreach (var line in orderLines)
            line.CompletedAcceptedQuantity = line.Quantity;
        order.Events.Add(Event(order, buyer.Id, "FinalizeRequested", completedAt.AddMinutes(-30)));
        order.Events.Add(Event(order, buyer.Id, "Finalize", completedAt.AddMinutes(-30)));
        order.Events.Add(Event(order, org, "ClosedFrom", completedAt, "Accepted", internalOnly: true));
        order.Events.Add(Event(order, org, "Completed", completedAt));
        order.Events.Add(Event(order, org, "Finalize", completedAt));
        var charge = Math.Round(order.Total * policy.Rate / 100, 0, MidpointRounding.AwayFromZero);
        account.CollectedBase = order.Total;
        account.Charge = charge;
        account.UpdatedAt = completedAt;
        db.Add(
            new MarketplaceCommissionEntry
            {
                OrderId = order.Id,
                BaseChange = order.Total,
                ChargeChange = charge,
                Reason = $"Order {order.Number} / {order.Id}",
                CreatedAt = completedAt,
            }
        );
        // Fees are settled a few days after completion; only orders completed in the last
        // OutstandingDays stay unpaid, so debt figures are small but non-zero.
        var feePaidAt = FeePaidAt(completedAt, now, random.Next(9));
        if (completedAt < now.AddDays(-OutstandingDays))
            db.Add(
                new MarketplaceCommissionReceipt
                {
                    OrderId = order.Id,
                    ActorId = admin,
                    Amount = charge,
                    Reference = $"DEMO-FEE-{++feeReference:D6}",
                    Issuer = "DEMO",
                    CreatedAt = feePaidAt,
                }
            );
        result.Completed++;
        result.CompletedValue += order.Total;

        SalesDocument Document(string kind, string number, DateTimeOffset at)
        {
            var document = new SalesDocument
            {
                OrganizationId = org,
                BuyerId = buyer.Id,
                SellerProfileId = profile.Id,
                RfqId = rfq.Id,
                Kind = kind,
                Number = number,
                State = "Draft",
                BuyerName = buyerName,
                SellerName = profile.DisplayName,
                Destination = destination,
                PaymentTerms = terms.Text,
                DeliveryMode = "AtOrder",
                CreatedAt = at,
                UpdatedAt = at,
            };
            document.RootId = document.Id;
            return document;
        }
    }

    private static SalesLine SalesLine(SalesDocument document, Line line, int position, Guid? source)
    {
        var gross = line.Quantity * line.UnitPrice;
        var discount = Math.Round(gross * line.DiscountRate / 100, 0, MidpointRounding.AwayFromZero);
        var net = gross - discount;
        var tax = Math.Round(net * line.TaxRate / 100, 0, MidpointRounding.AwayFromZero);
        return new SalesLine
        {
            DocumentId = document.Id,
            SourceLineId = source,
            ProductId = line.Product.Id,
            PurchasedCategoryCode = document.Kind == "Order" ? line.Product.CategoryCode : null,
            Position = position,
            Name = Cut(line.Product.NameVi, 200),
            Unit = line.Product.Unit,
            Specifications = Cut(line.Product.Packaging, 1000),
            Quantity = line.Quantity,
            UnitPrice = line.UnitPrice,
            DiscountRate = line.DiscountRate,
            TaxTreatment = "Rate",
            TaxCode = line.TaxRate == 5 ? "05" : "08",
            TaxRate = line.TaxRate,
            Discount = discount,
            Net = net,
            Tax = tax,
            Total = net + tax,
        };
    }

    private static SalesLine Copy(SalesDocument document, SalesLine source, int position, decimal accepted) =>
        new()
        {
            DocumentId = document.Id,
            SourceLineId = source.Id,
            ProductId = source.ProductId,
            Position = position,
            Name = source.Name,
            Unit = source.Unit,
            Specifications = source.Specifications,
            Quantity = source.Quantity,
            AcceptedQuantity = accepted,
            UnitPrice = source.UnitPrice,
            DiscountRate = source.DiscountRate,
            TaxTreatment = source.TaxTreatment,
            TaxCode = source.TaxCode,
            TaxRate = source.TaxRate,
            Discount = source.Discount,
            Net = source.Net,
            Tax = source.Tax,
            Total = source.Total,
        };

    private static SalesEvent Event(
        SalesDocument document,
        Guid actor,
        string action,
        DateTimeOffset at,
        string message = "",
        bool internalOnly = false
    ) =>
        new()
        {
            DocumentId = document.Id,
            ActorId = actor,
            Action = action,
            Message = message,
            Internal = internalOnly,
            CreatedAt = at,
        };

    private static RfqEvent RfqEvent(Rfq rfq, Guid actor, string action, string message, DateTimeOffset at) =>
        new()
        {
            RfqId = rfq.Id,
            Rfq = rfq,
            ActorId = actor,
            ActorRole = "Buyer",
            Action = action,
            Message = message,
            CreatedAt = at,
        };
}
