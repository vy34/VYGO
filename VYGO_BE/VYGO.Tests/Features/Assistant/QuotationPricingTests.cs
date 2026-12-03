using VYGO.Api.Features.Assistant.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class QuotationPricingTests
{
    private static readonly DateTimeOffset Today = new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);

    private static PricePoint Point(
        decimal price,
        string outcome = "Won",
        string name = "Cà phê Robusta",
        string unit = "kg",
        decimal quantity = 1000,
        Guid? product = null,
        int daysAgo = 10
    ) => new(product, name, unit, quantity, price, outcome, Today.AddDays(-daysAgo));

    [Fact]
    public void Range_comes_from_interquartile_history_and_prefers_won_prices()
    {
        var history = new[]
        {
            Point(50_000),
            Point(52_000),
            Point(54_000, "Sent"),
            Point(56_000, "Sent"),
            Point(70_000, "Lost"),
        };

        var price = QuotationPricing.Suggest(null, "cà phê robusta", 1000, "kg", "VND", history, null);

        Assert.Equal("History", price.Basis);
        Assert.Equal("Medium", price.Confidence);
        Assert.Equal(5, price.History.Count);
        Assert.Equal(2, price.History.Won);
        Assert.Equal(1, price.History.Lost);
        // Declined quotations do not widen the range: 50k, 52k, 54k, 56k → P25 51.5k, P75 54.5k.
        Assert.Equal(51_500, price.Low);
        Assert.Equal(54_500, price.High);
        // Median of won prices (50k, 52k) = 51k, raised to the bottom of the range.
        Assert.Equal(51_500, price.Recommended);
    }

    [Fact]
    public void Converts_history_between_kg_and_tons()
    {
        var history = new[] { Point(50, unit: "kg"), Point(51, unit: "kg"), Point(52_000, unit: "tons", quantity: 2) };

        var price = QuotationPricing.Suggest(null, "Cà phê Robusta", 2, "tons", "USD", history, null);

        Assert.Equal(3, price.History.Count);
        Assert.Equal(50_000, price.History.Min);
        Assert.Equal(52_000, price.History.Max);
    }

    [Fact]
    public void Reference_price_alone_gives_a_low_confidence_range()
    {
        var price = QuotationPricing.Suggest(null, "Hạt điều W320", 500, "kg", "VND", [], 200_000);

        Assert.Equal("Reference", price.Basis);
        Assert.Equal("Low", price.Confidence);
        Assert.Equal(190_000, price.Low);
        Assert.Equal(210_000, price.High);
        Assert.Equal(200_000, price.Recommended);
    }

    [Fact]
    public void No_evidence_means_no_price()
    {
        var price = QuotationPricing.Suggest(null, "Tiêu đen", 1, "tons", "VND", [Point(50_000)], null);

        Assert.Equal("None", price.Basis);
        Assert.Null(price.Low);
        Assert.Null(price.Recommended);
        Assert.Null(QuotationPricing.Clamp(99_000, price, "VND"));
    }

    [Fact]
    public void Product_id_match_ignores_lines_of_other_products_with_similar_names()
    {
        var robusta = Guid.NewGuid();
        var history = new[]
        {
            Point(50_000, product: robusta),
            Point(90_000, name: "Cà phê Robusta Honey", product: Guid.NewGuid()),
            Point(51_000, name: "Robusta"),
        };

        var price = QuotationPricing.Suggest(robusta, "Cà phê Robusta", 1000, "kg", "VND", history, null);

        Assert.Equal(2, price.History.Count);
        Assert.Equal(51_000, price.History.Max);
    }

    [Fact]
    public void Large_orders_lean_to_the_lower_half_of_the_range()
    {
        var history = Enumerable.Range(0, 8).Select(i => Point(50_000 + i * 1_000, quantity: 1000)).ToArray();

        var normal = QuotationPricing.Suggest(null, "Cà phê Robusta", 1000, "kg", "VND", history, null);
        var large = QuotationPricing.Suggest(null, "Cà phê Robusta", 5000, "kg", "VND", history, null);

        Assert.Equal("High", normal.Confidence);
        Assert.True(large.Recommended < normal.Recommended);
        Assert.True(large.Recommended >= large.Low);
    }

    [Fact]
    public void Model_prices_are_clamped_into_the_range()
    {
        var price = QuotationPricing.Suggest(null, "Hạt điều", 500, "kg", "VND", [], 200_000);

        Assert.Equal(210_000, QuotationPricing.Clamp(500_000, price, "VND"));
        Assert.Equal(190_000, QuotationPricing.Clamp(1, price, "VND"));
        Assert.Equal(200_000, QuotationPricing.Clamp(null, price, "VND"));
        Assert.Equal(204_300, QuotationPricing.Clamp(204_321, price, "VND"));
    }

    [Theory]
    [InlineData("Tấn", "tons")]
    [InlineData(" KG ", "kg")]
    [InlineData("Thùng", "boxes")]
    [InlineData("bao", "bao")]
    public void Catalogue_units_map_to_sales_units(string unit, string expected) =>
        Assert.Equal(expected, QuotationPricing.CanonicalUnit(unit));

    [Fact]
    public void Normalize_removes_diacritics_and_punctuation() =>
        Assert.Equal("ca phe robusta loai 1", QuotationPricing.Normalize("  Cà phê   Robusta – loại 1 "));
}
