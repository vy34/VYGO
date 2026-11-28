using System.Globalization;
using System.Text.Json;

namespace VYGO.Api.Features.Onboarding.Services;

public static class L3ScopePolicy
{
    public static readonly string[] Categories =
    [
        "coffee",
        "rice",
        "pepper",
        "cashew",
        "fruit",
        "vegetables",
        "seafood",
        "processed",
        "other",
    ];
    private static readonly string[] Eu =
        "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".Split(' ');

    public static bool IsCountry(string country)
    {
        if (country.Length != 2 || country != country.ToUpperInvariant())
            return false;
        try
        {
            return new RegionInfo(country).TwoLetterISORegionName == country;
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    public static string Text(JsonElement root, string key) =>
        root.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : "";

    public static string Scope(string snapshot)
    {
        using var json = JsonDocument.Parse(snapshot);
        return Text(json.RootElement, "l3Scope");
    }

    public static bool Matches(string snapshot, IEnumerable<string> categories, string destination)
    {
        using var json = JsonDocument.Parse(snapshot);
        var category = Text(json.RootElement, "l3Category");
        var country = Text(json.RootElement, "l3Country");
        // Historical prose cannot establish a structured scope.
        return Categories.Contains(category)
            && categories.Contains(category)
            && IsCountry(country)
            && (destination == country || destination == "EU" && Eu.Contains(country));
    }

    public static bool MatchesCategory(string snapshot, IEnumerable<string> categories)
    {
        using var json = JsonDocument.Parse(snapshot);
        var category = Text(json.RootElement, "l3Category");
        return Categories.Contains(category)
            && categories.Contains(category)
            && IsCountry(Text(json.RootElement, "l3Country"));
    }

    public static bool SameScope(string snapshot, string category, string country)
    {
        using var json = JsonDocument.Parse(snapshot);
        return Text(json.RootElement, "l3Category") == category && Text(json.RootElement, "l3Country") == country;
    }
}
