using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Suppliers.Contracts;

namespace VYGO.Api.Features.Suppliers.Services;

public sealed class GoogleSupplierTranslationService(HttpClient http, IConfiguration configuration, IMemoryCache cache)
    : ISupplierTranslationService
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private static readonly string[] Fields =
    [
        "tagline",
        "address",
        "workingHours",
        "growingRegions",
        "harvestCalendar",
        "facilities",
        "packaging",
        "leadTime",
        "delivery",
        "payment",
        "returns",
        "samples",
        "legalForm",
        "contactTitle",
        "languages",
        "exportMarkets",
        "customerSegments",
        "minimumOrder",
        "videoContext",
    ];

    // Bound concurrent outbound calls and coalesce requests for the same uncached profile.
    private static readonly SemaphoreSlim TranslationGate = new(1, 1);

    public async Task<SupplierResponse> TranslateAsync(SupplierResponse profile, CancellationToken cancellationToken)
    {
        var storefront = profile.Storefront is null
            ? null
            : JsonSerializer.SerializeToNode(profile.Storefront, JsonOptions)!.AsObject();
        var source = new List<string>();
        var setters = new List<Action<string>>();
        var description = profile.DescriptionEn?.Trim();
        void Add(string? text, Action<string> set)
        {
            if (string.IsNullOrWhiteSpace(text))
                return;
            source.Add(text);
            setters.Add(set);
        }
        if (string.IsNullOrWhiteSpace(description))
            Add(profile.DescriptionVi, text => description = text);
        if (storefront is not null)
        {
            foreach (var field in Fields)
                Add(storefront[field]?.GetValue<string>(), text => storefront[field] = text);
            void AddRows(string collection, params string[] fields)
            {
                foreach (var item in storefront[collection]?.AsArray() ?? [])
                    if (item is not null)
                        foreach (var field in fields)
                            Add(item[field]?.GetValue<string>(), text => item[field] = text);
            }
            AddRows("gallery", "caption", "location");
            AddRows("capacities", "productGroup", "season", "leadTime");
            AddRows("experiences", "title", "description", "market");
            AddRows("qualityReports", "scope");
        }
        if (source.Count > 0)
        {
            var key =
                "supplier-en:"
                + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(source))));
            await TranslationGate.WaitAsync(cancellationToken);
            try
            {
                if (!cache.TryGetValue<string[]>(key, out var translated))
                {
                    translated = await TranslateTextAsync(source, cancellationToken);
                    cache.Set(
                        key,
                        translated,
                        new MemoryCacheEntryOptions
                        {
                            AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(24),
                            Size = 1,
                        }
                    );
                }
                for (var index = 0; index < setters.Count; index++)
                    setters[index](translated![index]);
            }
            finally
            {
                TranslationGate.Release();
            }
        }
        return profile with
        {
            DescriptionEn = description,
            Storefront = storefront?.Deserialize<StorefrontContent>(JsonOptions),
        };
    }

    private async Task<string[]> TranslateTextAsync(List<string> source, CancellationToken cancellationToken)
    {
        var apiKey = configuration["Translation:Google:ApiKey"];
        if (string.IsNullOrWhiteSpace(apiKey))
            throw new SupplierException("TRANSLATION_NOT_CONFIGURED", 503);
        try
        {
            // Keep the key out of URLs and HTTP request logs.
            using var request = new HttpRequestMessage(
                HttpMethod.Post,
                "https://translation.googleapis.com/language/translate/v2"
            );
            request.Headers.Add("X-Goog-Api-Key", apiKey);
            request.Content = JsonContent.Create(
                new
                {
                    q = source,
                    target = "en",
                    source = "vi",
                    format = "text",
                }
            );
            using var response = await http.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
                throw new SupplierException("TRANSLATION_UNAVAILABLE", 503);
            using var json = await JsonDocument.ParseAsync(
                await response.Content.ReadAsStreamAsync(cancellationToken),
                cancellationToken: cancellationToken
            );
            var translations = json
                .RootElement.GetProperty("data")
                .GetProperty("translations")
                .EnumerateArray()
                .Select(item => System.Net.WebUtility.HtmlDecode(item.GetProperty("translatedText").GetString() ?? ""))
                .ToArray();
            if (translations.Length != source.Count || translations.Any(string.IsNullOrWhiteSpace))
                throw new SupplierException("TRANSLATION_UNAVAILABLE", 503);
            return translations;
        }
        catch (HttpRequestException)
        {
            throw new SupplierException("TRANSLATION_UNAVAILABLE", 503);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new SupplierException("TRANSLATION_UNAVAILABLE", 503);
        }
        catch (JsonException)
        {
            throw new SupplierException("TRANSLATION_UNAVAILABLE", 503);
        }
        catch (KeyNotFoundException)
        {
            throw new SupplierException("TRANSLATION_UNAVAILABLE", 503);
        }
        catch (InvalidOperationException)
        {
            throw new SupplierException("TRANSLATION_UNAVAILABLE", 503);
        }
    }
}
