using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Suppliers.Services;

// Development-only purchase history between the seeded buyers and the seeded/catalogue sellers,
// January 2025 → today, for purchase-trend pages and admin statistics. Each order is a complete
// document chain (RFQ → quotation → order → payment/delivery/receipt) in the shapes the sales
// workflow writes, with commission accounts so admin revenue figures have data.
// Deterministic (fixed random seed) and run once: skipped when any seeded buyer already has an RFQ
// or sales document. Accounts owned by real users are never involved.
public static class MarketplaceTradeSeeder
{
    private const string Zone = "Asia/Ho_Chi_Minh";
    private static readonly DateTimeOffset Start = new(2025, 1, 1, 0, 0, 0, TimeSpan.Zero);
    private static readonly double[] MonthWeight = [1.45, 0.75, 0.9, 0.95, 1.0, 1.0, 1.05, 1.15, 1.2, 1.05, 1.15, 1.4];

    public sealed class Result
    {
        public bool Skipped { get; set; }
        public int Orders { get; set; }
        public int Completed { get; set; }
        public int InProgress { get; set; }
        public int Cancelled { get; set; }
        public int Declined { get; set; }
        public int Documents { get; set; }
        public int Policies { get; set; }
        public int FeesSettled { get; set; }
        public decimal CompletedValue { get; set; }
    }

    private sealed record Buyer(Guid Id, MarketplaceSeeder.BuyerEntry Entry);

    private sealed record Seller(Guid Owner, SellerProfile Profile, Product[] Products);

    private sealed record Line(
        Product Product,
        decimal Quantity,
        decimal UnitPrice,
        decimal DiscountRate,
        decimal TaxRate
    );

    private sealed record Terms(string Text, object[] Schedule, decimal DepositShare, int BalanceDays, bool Prepaid);

    private sealed class Numbers(Dictionary<(Guid, string), long> next)
    {
        public string Take(Guid organization, string kind)
        {
            var key = (organization, kind);
            var value = next.GetValueOrDefault(key, 1);
            next[key] = value + 1;
            return $"{kind[..3].ToUpperInvariant()}-{value:D7}";
        }
    }

    public static async Task<Result> SeedAsync(
        IServiceProvider services,
        MarketplaceSeeder.Seed seed,
        DateTimeOffset now
    )
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var result = new Result();

        var buyers = new List<Buyer>();
        foreach (var entry in seed.Buyers)
            if (await users.FindByEmailAsync(MarketplaceSeeder.BuyerEmail(entry.TaxId)) is { } user)
                buyers.Add(new Buyer(user.Id, entry));
        var buyerIds = buyers.Select(b => b.Id).ToArray();
        if (
            buyers.Count == 0
            || await db.Rfqs.AnyAsync(r => buyerIds.Contains(r.BuyerId))
            || await db.Set<SalesDocument>().AnyAsync(d => buyerIds.Contains(d.BuyerId))
        )
        {
            result.Skipped = true;
            result.FeesSettled = await SettleOldFeesAsync(db, users, buyerIds, DateTimeOffset.UtcNow);
            return result;
        }
        var admin =
            (await users.GetUsersInRoleAsync(UserRoles.Admin)).OrderBy(u => u.Email).FirstOrDefault()
            ?? throw new InvalidOperationException(
                "Purchase history needs an admin account (run --bootstrap-admin first)."
            );

        // Only placeholder accounts: seeded sellers and catalogue suppliers, never real users.
        var sellerRows = await (
            from profile in db.SellerProfiles
            join user in db.Users on profile.OwnerUserId equals user.Id
            where
                profile.Status == SellerProfileStatus.Published
                && (user.Email!.EndsWith("@seed.vygo.invalid") || user.Email!.EndsWith("@catalog.vygo.invalid"))
            orderby profile.DisplayName
            select profile
        ).ToListAsync();
        var profileIds = sellerRows.Select(p => p.Id).ToArray();
        var products = await db
            .Products.Where(p =>
                profileIds.Contains(p.SellerProfileId)
                && p.Status == ProductStatus.Published
                && p.ReferencePrice > 0
                && p.Currency == "VND"
            )
            .OrderBy(p => p.NameVi)
            .ToListAsync();
        var sellers = sellerRows
            .Select(p => new Seller(p.OwnerUserId, p, [.. products.Where(x => x.SellerProfileId == p.Id)]))
            .Where(s => s.Products.Length > 0)
            .ToArray();

        await using var transaction = await db.Database.BeginTransactionAsync();
        var policies = await EnsurePoliciesAsync(db, sellers, admin.Id, result);
        var numbers = new Numbers(await NextNumbersAsync(db, sellers));
        var rfqNumber = await NextRfqNumberAsync(db);
        var random = new Random(20250101);
        var feeReference = 0;
        db.ChangeTracker.AutoDetectChangesEnabled = false;

        var plans = new List<(Buyer Buyer, DateTimeOffset At)>();
        foreach (var buyer in buyers)
        {
            var rate = 0.8 + 0.35 * buyer.Entry.Categories.Length;
            for (var month = Start; month < now; month = month.AddMonths(1))
            {
                var growth = 0.8 + 0.5 * (month - Start).TotalDays / 730;
                var count = Poisson(random, rate * MonthWeight[month.Month - 1] * growth);
                for (var i = 0; i < count; i++)
                {
                    var at = month
                        .AddDays(random.Next(DateTime.DaysInMonth(month.Year, month.Month)))
                        .AddHours(1 + random.Next(9))
                        .AddMinutes(random.Next(60));
                    if (at < now.AddHours(-6))
                        plans.Add((buyer, at));
                }
            }
        }
        var preferred = buyers.ToDictionary(b => b.Id, b => Preferred(random, b, sellers));

        var pending = 0;
        foreach (var (buyer, at) in plans.OrderBy(p => p.At).ThenBy(p => p.Buyer.Entry.TaxId))
        {
            var choices = preferred[buyer.Id];
            if (choices.Length == 0)
                continue;
            var seller =
                random.NextDouble() < 0.15
                    ? Compatible(sellers, buyer.Entry).OrderBy(_ => random.Next()).FirstOrDefault() ?? choices[0]
                    : choices[Weighted(random, choices.Select((_, i) => 1.0 / (i + 1)).ToArray())];
            var lines = Lines(random, buyer.Entry, seller, at);
            if (lines.Count == 0)
                continue;
            var policy = policies[seller.Owner];
            Order(
                db,
                random,
                numbers,
                buyer,
                seller,
                lines,
                at,
                now,
                policy,
                admin.Id,
                ref rfqNumber,
                ref feeReference,
                result
            );
            if (++pending % 100 == 0)
            {
                db.ChangeTracker.DetectChanges();
                await db.SaveChangesAsync();
                db.ChangeTracker.Clear();
            }
        }
        db.ChangeTracker.DetectChanges();
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        db.ChangeTracker.AutoDetectChangesEnabled = true;
        return result;
    }

    private const int OutstandingDays = 10;

    private static DateTimeOffset FeePaidAt(DateTimeOffset completedAt, DateTimeOffset now, int days)
    {
        var paidAt = completedAt.AddDays(2 + days);
        return paidAt < now ? paidAt : completedAt.AddHours(12);
    }

    // Brings an existing seed in line with the rule above: commission of seeded orders completed more
    // than OutstandingDays ago is recorded as received. Only orders of seeded buyers without any receipt.
    private static async Task<int> SettleOldFeesAsync(
        VygoDbContext db,
        UserManager<ApplicationUser> users,
        Guid[] buyerIds,
        DateTimeOffset now
    )
    {
        var admin = (await users.GetUsersInRoleAsync(UserRoles.Admin)).OrderBy(u => u.Email).FirstOrDefault();
        if (admin is null)
            return 0;
        var cutoff = now.AddDays(-OutstandingDays);
        var due = await (
            from order in db.Set<SalesDocument>()
            join account in db.Set<MarketplaceCommissionAccount>() on order.Id equals account.OrderId
            where
                buyerIds.Contains(order.BuyerId)
                && order.Kind == "Order"
                && order.CompletedAt != null
                && order.CompletedAt < cutoff
                && account.Charge > 0
                && !db.Set<MarketplaceCommissionReceipt>().Any(r => r.OrderId == order.Id)
            orderby order.CompletedAt
            select new
            {
                order.Id,
                CompletedAt = order.CompletedAt!.Value,
                account.Charge,
            }
        ).ToListAsync();
        if (due.Count == 0)
            return 0;
        var references = await db.Set<MarketplaceCommissionReceipt>()
            .Where(r => r.Issuer == "DEMO" && r.Reference.StartsWith("DEMO-FEE-"))
            .Select(r => r.Reference)
            .ToListAsync();
        var next = references
            .Select(r => int.TryParse(r["DEMO-FEE-".Length..], out var n) ? n : 0)
            .DefaultIfEmpty(0)
            .Max();
        var random = new Random(20261208);
        foreach (var item in due)
            db.Add(
                new MarketplaceCommissionReceipt
                {
                    OrderId = item.Id,
                    ActorId = admin.Id,
                    Amount = item.Charge,
                    Reference = $"DEMO-FEE-{++next:D6}",
                    Issuer = "DEMO",
                    CreatedAt = FeePaidAt(item.CompletedAt, now, random.Next(9)),
                }
            );
        await db.SaveChangesAsync();
        return due.Count;
    }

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

    private static Terms PickTerms(Random random, MarketplaceSeeder.BuyerEntry buyer)
    {
        var roll = random.NextDouble();
        var retail = buyer.BusinessType is "retailer" or "distributor";
        if (roll < (retail ? 0.25 : 0.4))
            return new(
                "Trả trước 100%",
                [ScheduleLine("Trả trước toàn bộ", "Balance", 0, "OrderConfirmed", 3, true)],
                0,
                0,
                true
            );
        if (roll < 0.75)
            return new(
                "Thanh toán 100% trong 30 ngày sau khi nhận đủ hàng",
                [ScheduleLine("Thanh toán sau khi nhận đủ hàng", "Balance", 0, "FullReceipt", 30, false)],
                0,
                30,
                false
            );
        return new(
            "Đặt cọc 30%, thanh toán 70% trong 15 ngày sau khi nhận đủ hàng",
            [
                ScheduleLine("Đặt cọc 30%", "Percentage", 30, "OrderConfirmed", 3, true),
                ScheduleLine("Thanh toán phần còn lại", "Balance", 0, "FullReceipt", 15, false),
            ],
            0.3m,
            15,
            false
        );
    }

    private static object ScheduleLine(
        string label,
        string amountType,
        decimal value,
        string trigger,
        int days,
        bool beforeDelivery
    ) =>
        new Dictionary<string, object?>
        {
            ["Id"] = Guid.NewGuid(),
            ["Label"] = label,
            ["AmountType"] = amountType,
            ["Value"] = value,
            ["Trigger"] = trigger,
            ["Days"] = days,
            ["DueOn"] = null,
            ["RequiredBeforeDelivery"] = beforeDelivery,
        };

    private static string InstallmentKey(object line) =>
        ((Guid)((Dictionary<string, object?>)line)["Id"]!).ToString("N");

    // Retail, distribution and F&B chains buy finished goods; manufacturers and importers buy
    // ingredients and raw commodities (rice, coffee beans, pepper, frozen seafood, gelatin, IQF fruit).
    private static bool Fits(MarketplaceSeeder.BuyerEntry buyer, Product product)
    {
        var categories = buyer.Categories;
        var raw = product.Unit is "tons" or "kg";
        var name = product.NameVi;
        var category = product.CategoryCode;
        if (category == "seeds")
            return buyer.BusinessType == "importer";
        if (name.StartsWith("Gelatin", StringComparison.Ordinal))
            return buyer.BusinessType == "manufacturer"
                && (categories.Contains("ingredients") || categories.Contains("processed"));
        var inCategory =
            categories.Contains(category)
            || categories.Contains("processed")
                && category is "dairy" or "beverages" or "tea" or "snacks" or "instant-food" or "condiments"
            || categories.Contains("coffee") && category is "tea" or "beverages"
            || categories.Contains("fruit") && category is "ingredients" or "beverages"
            || categories.Contains("rice") && category == "grains";
        if (!inCategory)
            return false;
        if (buyer.BusinessType is "manufacturer" or "importer")
            return raw || category == "coffee" && name.Contains("hạt", StringComparison.OrdinalIgnoreCase);
        return true;
    }

    private static IEnumerable<Seller> Compatible(IEnumerable<Seller> sellers, MarketplaceSeeder.BuyerEntry buyer) =>
        sellers.Where(s => s.Products.Any(p => Fits(buyer, p)));

    private static Seller[] Preferred(Random random, Buyer buyer, Seller[] sellers)
    {
        var compatible = Compatible(sellers, buyer.Entry).ToList();
        var count = Math.Min(compatible.Count, 3 + random.Next(4));
        return [.. compatible.OrderBy(_ => random.Next()).Take(count)];
    }

    private static List<Line> Lines(Random random, MarketplaceSeeder.BuyerEntry buyer, Seller seller, DateTimeOffset at)
    {
        var month = at.ToOffset(TimeSpan.FromHours(7)).Month;
        var pool = seller.Products.Where(p => Fits(buyer, p)).ToList();
        var weights = pool.Select(p => Season(p, month)).ToList();
        var count = Math.Min(pool.Count, 1 + Weighted(random, [0.35, 0.3, 0.2, 0.15]));
        var lines = new List<Line>();
        for (var i = 0; i < count && pool.Count > 0; i++)
        {
            if (weights.Sum() <= 0)
                break;
            var index = Weighted(random, [.. weights]);
            var product = pool[index];
            pool.RemoveAt(index);
            weights.RemoveAt(index);
            var years = (at - Start).TotalDays / 365;
            var price =
                product.ReferencePrice!.Value * (decimal)((0.82 + random.NextDouble() * 0.12) * (0.96 + 0.04 * years));
            price = price >= 1_000_000 ? Math.Round(price / 1000, 0) * 1000 : Math.Round(price / 100, 0) * 100;
            var quantity = Quantity(random, buyer, product, price);
            var gross = quantity * price;
            var discountRate =
                gross > 500_000_000 ? 3
                : gross > 200_000_000 ? 2
                : 0;
            var taxRate =
                product.CategoryCode is "rice" or "pepper" or "seeds"
                || product.Unit == "kg"
                    && product.CategoryCode != "other"
                    && !product.NameVi.StartsWith("Gelatin", StringComparison.Ordinal) ? 5
                : 8;
            lines.Add(new Line(product, quantity, price, discountRate, taxRate));
        }
        return lines;
    }

    private static decimal Quantity(Random random, MarketplaceSeeder.BuyerEntry buyer, Product product, decimal price)
    {
        var big = buyer.BusinessType is "manufacturer" or "importer";
        if (product.Unit == "tons")
        {
            var declared = decimal.TryParse(buyer.Quantity, CultureInfo.InvariantCulture, out var q) ? q : 50;
            if (buyer.Unit == "containers")
                declared *= 20;
            var baseTons = Math.Clamp(declared / 15, 2, 60);
            return Math.Max(1, Math.Round(baseTons * (decimal)(0.5 + random.NextDouble())));
        }
        var target = (decimal)(
            buyer.BusinessType == "other" ? 15_000_000 + random.NextDouble() * 70_000_000
            : big ? 40_000_000 + random.NextDouble() * 260_000_000
            : 30_000_000 + random.NextDouble() * 220_000_000
        );
        var step = product.Unit == "kg" ? 50 : 24;
        return Math.Max(step, Math.Round(target / price / step) * step);
    }

    private static double Season(Product product, int month)
    {
        var name = product.NameVi;
        if (name.Contains("Trung Thu", StringComparison.OrdinalIgnoreCase))
            return month switch
            {
                8 => 6,
                7 or 9 => 3,
                _ => 0,
            };
        if (
            name.Contains("Hộp quà", StringComparison.OrdinalIgnoreCase)
            || name.Contains("Phúc Song Lân", StringComparison.Ordinal)
            || name.Contains("Emily", StringComparison.Ordinal)
        )
            return month switch
            {
                12 or 1 => 4.5,
                11 => 3,
                10 => 1.4,
                2 => 0.5,
                _ => 0.3,
            };
        if (product.CategoryCode == "pepper")
            return month is >= 3 and <= 5 ? 2.2 : 0.8;
        if (product.CategoryCode == "coffee" && name.Contains("hạt", StringComparison.OrdinalIgnoreCase))
            return month is 11 or 12 or 1 or 2 ? 1.6 : 0.9;
        if (product.CategoryCode == "rice")
            return month is 3 or 4 or 8 or 9 ? 1.35 : 0.95;
        if (product.CategoryCode == "seafood")
            return month is 11 or 12 or 1 ? 1.35 : 0.95;
        if (
            name.Contains("Sữa", StringComparison.OrdinalIgnoreCase)
            || name.Contains("Trà", StringComparison.OrdinalIgnoreCase)
            || name.Contains("Kombucha", StringComparison.Ordinal)
            || name.Contains("Nước", StringComparison.OrdinalIgnoreCase)
        )
            return month is >= 4 and <= 8 ? 1.35 : 0.9;
        if (
            name.StartsWith("Mì", StringComparison.Ordinal)
            || name.Contains("Phở", StringComparison.Ordinal)
            || name.Contains("Miến", StringComparison.Ordinal)
            || name.Contains("Hủ tiếu", StringComparison.Ordinal)
        )
            return month is 9 or 10 or 11 or 12 or 1 ? 1.25 : 0.95;
        return 1;
    }

    private static async Task<Dictionary<Guid, MarketplaceCommissionPolicy>> EnsurePoliciesAsync(
        VygoDbContext db,
        Seller[] sellers,
        Guid admin,
        Result result
    )
    {
        var owners = sellers.Select(s => s.Owner).ToArray();
        var existing = await db.Set<MarketplaceCommissionPolicy>()
            .Where(p => owners.Contains(p.SellerId) && p.AcceptedAt != null)
            .ToListAsync();
        var policies = new Dictionary<Guid, MarketplaceCommissionPolicy>();
        foreach (var seller in sellers)
        {
            var current = existing.Where(p => p.SellerId == seller.Owner).MaxBy(p => p.CreatedAt);
            if (current is null)
            {
                var rate = 3 + SHA256.HashData(seller.Owner.ToByteArray())[0] % 3;
                current = new MarketplaceCommissionPolicy
                {
                    SellerId = seller.Owner,
                    Rate = rate,
                    Terms = $"Phí sàn {rate}% trên giá trị đơn hàng hoàn tất (dữ liệu demo).",
                    CreatedBy = admin,
                    CreatedAt = Start.AddDays(-12),
                    AcceptedAt = Start.AddDays(-11),
                };
                db.Add(current);
                result.Policies++;
            }
            policies[seller.Owner] = current;
        }
        await db.SaveChangesAsync();
        return policies;
    }

    private static async Task<Dictionary<(Guid, string), long>> NextNumbersAsync(VygoDbContext db, Seller[] sellers)
    {
        var owners = sellers.Select(s => s.Owner).ToArray();
        var rows = await db.Set<SalesDocument>()
            .Where(d => owners.Contains(d.OrganizationId))
            .Select(d => new
            {
                d.OrganizationId,
                d.Kind,
                d.Number,
            })
            .ToListAsync();
        var next = new Dictionary<(Guid, string), long>();
        foreach (var row in rows)
        {
            var dash = row.Number.IndexOf('-');
            if (dash >= 0 && long.TryParse(row.Number[(dash + 1)..], out var value))
                next[(row.OrganizationId, row.Kind)] = Math.Max(
                    next.GetValueOrDefault((row.OrganizationId, row.Kind), 1),
                    value + 1
                );
        }
        return next;
    }

    private static async Task<long> NextRfqNumberAsync(VygoDbContext db)
    {
        var numbers = await db.Rfqs.Where(r => r.Number != "").Select(r => r.Number).ToListAsync();
        return numbers.Select(n => long.TryParse(n, out var v) ? v : 0).DefaultIfEmpty(0).Max() + 1;
    }

    private static DateTimeOffset Business(DateTimeOffset at) =>
        at.ToOffset(TimeSpan.FromHours(7)).DayOfWeek == DayOfWeek.Sunday ? at.AddDays(1) : at;

    private static int Poisson(Random random, double mean)
    {
        var limit = Math.Exp(-mean);
        var count = 0;
        var product = random.NextDouble();
        while (product > limit)
        {
            count++;
            product *= random.NextDouble();
        }
        return count;
    }

    private static int Weighted(Random random, double[] weights)
    {
        var total = weights.Sum();
        var pick = random.NextDouble() * total;
        for (var i = 0; i < weights.Length; i++)
        {
            pick -= weights[i];
            if (pick < 0)
                return i;
        }
        return weights.Length - 1;
    }

    private static string Cut(string value, int length) => value.Length <= length ? value : value[..length];
}
