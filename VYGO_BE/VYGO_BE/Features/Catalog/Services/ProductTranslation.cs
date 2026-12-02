using System.Text.Json;
using System.Text.Json.Nodes;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Catalog.Models;

namespace VYGO.Api.Features.Catalog.Services;

/// <summary>
/// Which public product texts get a machine translation into English, and how stored translations are shown.
/// Only texts the seller left without English are translated; the seller's own English always wins. Keys are
/// "{product id N}:{field path}" under <c>TranslationSources.Product</c>.
/// </summary>
public static class ProductTranslation
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    // Bilingual { vi, en } texts in ProductContent.
    private static readonly string[] PairFields =
    [
        "leadTime",
        "delivery",
        "shippingFee",
        "payment",
        "claims",
        "samplePolicy",
    ];

    /// <summary>Vietnamese texts without an English version, keyed by translation source id.</summary>
    public static Dictionary<string, string> Sources(Product product)
    {
        var prefix = product.Id.ToString("N") + ":";
        var result = new Dictionary<string, string>();
        void Add(string path, string? vi, string? en)
        {
            if (!string.IsNullOrWhiteSpace(vi) && string.IsNullOrWhiteSpace(en))
                result[prefix + path] = vi.Trim();
        }
        Add("name", product.NameVi, product.NameEn);
        Add("description", product.DescriptionVi, product.DescriptionEn);
        Add("packaging", product.Packaging, null);
        var content = Content(product.ContentJson);
        for (var i = 0; i < content.Highlights.Length; i++)
            Add($"highlight.{i}", content.Highlights[i].Vi, content.Highlights[i].En);
        for (var i = 0; i < content.Specifications.Length; i++)
        {
            var spec = content.Specifications[i];
            Add($"spec.{i}.name", spec.NameVi, spec.NameEn);
            Add($"spec.{i}.value", spec.ValueVi, spec.ValueEn);
        }
        for (var i = 0; i < content.Media.Length; i++)
            Add($"media.{i}.caption", content.Media[i].CaptionVi, content.Media[i].CaptionEn);
        for (var i = 0; i < content.Certificates.Length; i++)
            Add($"certificate.{i}.scope", content.Certificates[i].Scope, content.Certificates[i].ScopeEn);
        var node = JsonSerializer.SerializeToNode(content, JsonOptions)!.AsObject();
        foreach (var field in PairFields)
            Add(field, Text(node[field]?["vi"]), Text(node[field]?["en"]));
        return result;
    }

    /// <summary>Copies stored English translations into the response's English slots.</summary>
    public static ProductResponse Apply(ProductResponse response, IReadOnlyDictionary<string, string> translations)
    {
        var prefix = response.Id.ToString("N") + ":";
        var found = translations
            .Where(x => x.Key.StartsWith(prefix, StringComparison.Ordinal))
            .ToDictionary(x => x.Key[prefix.Length..], x => x.Value);
        if (found.Count == 0)
            return response;

        var content = JsonSerializer.SerializeToNode(response.Content, JsonOptions)!.AsObject();
        void SetIn(JsonNode? parent, string property, string path)
        {
            if (parent is JsonObject target && found.TryGetValue(path, out var text))
                target[property] = text;
        }
        var index = 0;
        foreach (var item in content["highlights"] as JsonArray ?? [])
            SetIn(item, "en", $"highlight.{index++}");
        index = 0;
        foreach (var item in content["specifications"] as JsonArray ?? [])
        {
            SetIn(item, "nameEn", $"spec.{index}.name");
            SetIn(item, "valueEn", $"spec.{index++}.value");
        }
        index = 0;
        foreach (var item in content["media"] as JsonArray ?? [])
            SetIn(item, "captionEn", $"media.{index++}.caption");
        index = 0;
        foreach (var item in content["certificates"] as JsonArray ?? [])
            SetIn(item, "scopeEn", $"certificate.{index++}.scope");
        foreach (var field in PairFields)
            SetIn(content[field], "en", field);

        return response with
        {
            NameEn = response.NameEn ?? found.GetValueOrDefault("name"),
            DescriptionEn = response.DescriptionEn ?? found.GetValueOrDefault("description"),
            PackagingEn = found.GetValueOrDefault("packaging"),
            Content = content.Deserialize<ProductContent>(JsonOptions) ?? response.Content,
            MachineTranslated = true,
        };
    }

    private static ProductContent Content(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<ProductContent>(json) ?? new();
        }
        catch (JsonException)
        {
            return new();
        }
    }

    private static string? Text(JsonNode? node) =>
        node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}
