using System.Text.Json;

namespace VYGO.Api.Features.Onboarding.Services;

internal static class BuyerCategoryPolicy
{
    internal static readonly string[] Allowed =
    [
        "coffee",
        "rice",
        "pepper",
        "cashew",
        "fruit",
        "vegetables",
        "seafood",
        "processed",
        "tea",
        "beverages",
        "dairy",
        "snacks",
        "instant-food",
        "condiments",
        "ingredients",
        "seeds",
        "grains",
    ];

    public static string[] Read(JsonElement profile)
    {
        string[] values;
        if (profile.TryGetProperty("categories", out var categories))
        {
            if (categories.ValueKind != JsonValueKind.Array)
                return [];
            var items = categories.EnumerateArray().ToArray();
            if (
                items.Length == 0
                || items.Length > Allowed.Length
                || items.Any(item => item.ValueKind != JsonValueKind.String)
            )
                return [];
            values = items.Select(item => item.GetString()!.Trim()).ToArray();
        }
        else
            values =
                profile.TryGetProperty("category", out var category) && category.ValueKind == JsonValueKind.String
                    ? [category.GetString()!.Trim()]
                    : [];
        return values.All(Allowed.Contains) && values.Distinct().Count() == values.Length ? values : [];
    }
}
