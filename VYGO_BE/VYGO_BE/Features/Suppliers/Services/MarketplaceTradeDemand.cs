using System.Globalization;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Catalog.Models;

namespace VYGO.Api.Features.Suppliers.Services;

public static partial class MarketplaceTradeSeeder
{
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
                    && !product.NameVi.StartsWith("Gelatin", StringComparison.Ordinal)
                    ? 5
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
}
