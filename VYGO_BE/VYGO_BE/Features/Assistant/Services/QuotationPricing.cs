using System.Globalization;
using System.Text;
using VYGO.Api.Features.Assistant.Contracts;

namespace VYGO.Api.Features.Assistant.Services;

/// <summary>A past priced line of the seller: an order, contract or quotation sent to a buyer.</summary>
/// <param name="Outcome">Won (order, contract or accepted quotation), Lost (declined quotation) or Sent.</param>
public sealed record PricePoint(
    Guid? ProductId,
    string Name,
    string Unit,
    decimal Quantity,
    decimal UnitPrice,
    string Outcome,
    DateTimeOffset At
);

/// <summary>
/// Deterministic price suggestion for a quotation line. The range comes only from the seller's own history and the
/// product's reference price; the language model may pick a price inside it but never outside it.
/// </summary>
public static class QuotationPricing
{
    /// <summary>Converts a price per <paramref name="from"/> into a price per <paramref name="to"/>.</summary>
    public static decimal? ConvertUnitPrice(decimal price, string from, string to)
    {
        if (from == to)
            return price;
        return (from, to) switch
        {
            ("kg", "tons") => price * 1000,
            ("tons", "kg") => price / 1000,
            _ => null,
        };
    }

    /// <summary>Maps a catalogue unit typed by the seller ("Kg", "tấn", "ton") to a sales unit code.</summary>
    public static string CanonicalUnit(string unit) =>
        Normalize(unit) switch
        {
            "kg" or "kgs" or "kilogram" or "kilograms" => "kg",
            "tan" or "ton" or "tons" or "tonne" or "tonnes" or "t" or "mt" => "tons",
            "container" or "containers" or "cont" => "containers",
            "cai" or "piece" or "pieces" or "pcs" => "pieces",
            "thung" or "box" or "boxes" or "carton" or "cartons" => "boxes",
            var other => other,
        };

    public static decimal? ConvertQuantity(decimal quantity, string from, string to)
    {
        if (from == to)
            return quantity;
        return (from, to) switch
        {
            ("kg", "tons") => quantity / 1000,
            ("tons", "kg") => quantity * 1000,
            _ => null,
        };
    }

    /// <summary>Lower case, no diacritics, single spaces: "Cà phê  Robusta" → "ca phe robusta".</summary>
    public static string Normalize(string text)
    {
        var decomposed = text.Trim().ToLowerInvariant().Replace('đ', 'd').Normalize(NormalizationForm.FormD);
        var result = new StringBuilder(decomposed.Length);
        var space = false;
        foreach (var c in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) == UnicodeCategory.NonSpacingMark)
                continue;
            if (char.IsLetterOrDigit(c))
            {
                result.Append(c);
                space = false;
            }
            else if (!space && result.Length > 0)
            {
                result.Append(' ');
                space = true;
            }
        }
        return result.ToString().TrimEnd();
    }

    /// <summary>Same product id, or names that are equal or contain each other (at least 4 characters).</summary>
    public static bool Matches(Guid? productId, string name, PricePoint point)
    {
        if (productId is not null && point.ProductId == productId)
            return true;
        if (productId is not null && point.ProductId is not null)
            return false;
        var a = Normalize(name);
        var b = Normalize(point.Name);
        if (a.Length == 0 || b.Length == 0)
            return false;
        return a == b || Math.Min(a.Length, b.Length) >= 4 && (a.Contains(b) || b.Contains(a));
    }

    public static PriceSuggestion Suggest(
        Guid? productId,
        string name,
        decimal quantity,
        string unit,
        string currency,
        IEnumerable<PricePoint> history,
        decimal? referencePrice
    )
    {
        var points = history
            .Where(p => Matches(productId, name, p))
            .Select(p => new
            {
                Price = ConvertUnitPrice(p.UnitPrice, p.Unit, unit),
                Quantity = ConvertQuantity(p.Quantity, p.Unit, unit),
                p.Outcome,
                p.At,
            })
            .Where(p => p.Price is > 0)
            .OrderByDescending(p => p.At)
            .Take(50)
            .ToArray();

        // Declined quotations show where buyers said no; they count for the history but not for the range.
        var accepted = points.Where(p => p.Outcome != "Lost").Select(p => p.Price!.Value).ToArray();
        var all = points.Select(p => p.Price!.Value).ToArray();
        var won = points.Where(p => p.Outcome == "Won").Select(p => p.Price!.Value).ToArray();
        var quantities = points.Where(p => p.Quantity is > 0).Select(p => p.Quantity!.Value).ToArray();
        var historyStats = new PriceHistory(
            points.Length,
            won.Length,
            points.Count(p => p.Outcome == "Lost"),
            all.Length > 0 ? Round(all.Min(), currency) : null,
            all.Length > 0 ? Round(all.Max(), currency) : null,
            all.Length > 0 ? Round(Percentile(all, .5m), currency) : null,
            points.Length > 0 ? Round(points[0].Price!.Value, currency) : null,
            points.Length > 0 ? points[0].At : null,
            quantities.Length > 0 ? Percentile(quantities, .5m) : null
        );
        var reference = referencePrice is > 0 ? Round(referencePrice.Value, currency) : (decimal?)null;

        decimal low,
            high,
            recommended;
        string basis,
            confidence;
        if (accepted.Length >= 3)
        {
            low = Percentile(accepted, .25m);
            high = Percentile(accepted, .75m);
            recommended = won.Length > 0 ? Percentile(won, .5m) : Percentile(accepted, .5m);
            if (high - low < recommended * .02m)
            {
                // Identical past prices: keep a narrow but usable range around them.
                low = Math.Min(low, recommended * .98m);
                high = Math.Max(high, recommended * 1.02m);
            }
            basis = reference is null ? "History" : "HistoryAndReference";
            confidence = accepted.Length >= 8 ? "High" : "Medium";
        }
        else if (accepted.Length > 0 || reference is not null)
        {
            var sources = accepted.Concat(reference is null ? [] : new[] { reference.Value }).ToArray();
            recommended = won.Length > 0 ? won.Average() : sources.Average();
            low = Math.Min(sources.Min(), recommended * .95m);
            high = Math.Max(sources.Max(), recommended * 1.05m);
            basis =
                accepted.Length == 0 ? "Reference"
                : reference is null ? "History"
                : "HistoryAndReference";
            // One or two past prices, or a catalogue price alone, are weak evidence; both together are better.
            confidence = accepted.Length > 0 && reference is not null ? "Medium" : "Low";
        }
        else
            return new(null, null, null, "None", "None", reference, historyStats);

        // Large orders lean towards the lower half of the range, small orders towards the upper half.
        if (historyStats.MedianQuantity is > 0 && quantity > 0)
        {
            var ratio = quantity / historyStats.MedianQuantity.Value;
            if (ratio >= 2)
                recommended -= (recommended - low) / 2;
            else if (ratio <= .5m)
                recommended += (high - recommended) / 2;
        }
        recommended = Math.Clamp(recommended, low, high);
        return new(
            Round(low, currency),
            Round(high, currency),
            Round(recommended, currency),
            basis,
            confidence,
            reference,
            historyStats
        );
    }

    /// <summary>Keeps a model-chosen price inside the computed range; no range means no automatic price.</summary>
    public static decimal? Clamp(decimal? price, PriceSuggestion suggestion, string currency)
    {
        if (suggestion.Low is not decimal low || suggestion.High is not decimal high)
            return null;
        if (price is not decimal value || value <= 0)
            return suggestion.Recommended;
        return Round(Math.Clamp(value, low, high), currency);
    }

    /// <summary>VND to whole đồng (to the hundred above 10,000), foreign currencies to cents.</summary>
    public static decimal Round(decimal value, string currency) =>
        currency is "VND" or ""
            ? value >= 10_000
                ? Math.Round(value / 100, MidpointRounding.AwayFromZero) * 100
                : Math.Round(value, MidpointRounding.AwayFromZero)
            : Math.Round(value, 2, MidpointRounding.AwayFromZero);

    /// <summary>Linear interpolation between closest ranks.</summary>
    public static decimal Percentile(IReadOnlyCollection<decimal> values, decimal p)
    {
        var sorted = values.Order().ToArray();
        if (sorted.Length == 1)
            return sorted[0];
        var rank = p * (sorted.Length - 1);
        var lower = (int)Math.Floor(rank);
        var upper = Math.Min(lower + 1, sorted.Length - 1);
        return sorted[lower] + (sorted[upper] - sorted[lower]) * (rank - lower);
    }
}
