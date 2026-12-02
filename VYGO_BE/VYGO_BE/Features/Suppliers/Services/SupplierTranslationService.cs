using System.Text.Json;
using System.Text.Json.Nodes;
using VYGO.Api.Features.Assistant.Contracts;
using VYGO.Api.Features.Assistant.Models;
using VYGO.Api.Features.Assistant.Services;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Suppliers.Services;

/// <summary>
/// English version of a public supplier profile (storefront texts and the reviewed scopes in the public verification
/// report). Each public free-text field is translated once with the configured
/// translator (<c>Assistant:TranslationProvider</c>: Claude, the free OPUS-MT service or Google) and stored, so later
/// views and the background pre-translation read it from the database. Identity, contact, legal and numeric data are
/// never sent for translation.
/// </summary>
public sealed class SupplierTranslationService(
    VygoDbContext db,
    IChatTranslationService translator,
    ILogger<SupplierTranslationService> logger
) : ISupplierTranslationService
{
    private const string Target = "en";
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

    private static readonly (string Collection, string[] Fields)[] Rows =
    [
        ("gallery", ["caption", "location"]),
        ("capacities", ["productGroup", "season", "leadTime"]),
        ("experiences", ["title", "description", "market"]),
        ("qualityReports", ["scope"]),
    ];

    public Task<SupplierResponse> TranslateAsync(SupplierResponse profile, CancellationToken cancellationToken) =>
        TranslateAsync(profile, translateMissing: true, cancellationToken);

    /// <summary>
    /// With <paramref name="translateMissing"/> false only stored translations are applied (no translator call).
    /// </summary>
    public async Task<SupplierResponse> TranslateAsync(
        SupplierResponse profile,
        bool translateMissing,
        CancellationToken cancellationToken
    ) => (await TranslateCoreAsync(profile, translateMissing, cancellationToken)).Profile;

    /// <summary>Translates and stores the missing fields; returns how many translator calls were made.</summary>
    public async Task<int> PrepareAsync(SupplierResponse profile, CancellationToken cancellationToken) =>
        (await TranslateCoreAsync(profile, translateMissing: true, cancellationToken)).Calls;

    private async Task<(SupplierResponse Profile, int Calls)> TranslateCoreAsync(
        SupplierResponse profile,
        bool translateMissing,
        CancellationToken cancellationToken
    )
    {
        var calls = 0;
        var storefront = profile.Storefront is null
            ? null
            : JsonSerializer.SerializeToNode(profile.Storefront, JsonOptions)!.AsObject();
        var texts = new Dictionary<string, string>();
        var setters = new Dictionary<string, Action<string>>();
        var prefix = profile.Id.ToString("N") + ":";
        string? description = profile.DescriptionEn?.Trim();
        void Add(string path, string? text, Action<string> set)
        {
            if (string.IsNullOrWhiteSpace(text))
                return;
            texts[prefix + path] = text;
            setters[prefix + path] = set;
        }
        if (string.IsNullOrWhiteSpace(description))
            Add("description", profile.DescriptionVi, text => description = text);
        if (storefront is not null)
        {
            foreach (var field in Fields)
                Add(field, Text(storefront[field]), text => storefront[field] = text);
            foreach (var (collection, fields) in Rows)
            {
                var index = 0;
                foreach (var item in storefront[collection] as JsonArray ?? [])
                {
                    if (item is JsonObject row)
                        foreach (var field in fields)
                            Add($"{collection}.{index}.{field}", Text(row[field]), text => row[field] = text);
                    index++;
                }
            }
        }
        // Public verification report: the reviewed scopes are free text written by reviewers.
        var report = profile.TrustReport;
        var l3Scopes = report?.L3Scopes.ToArray() ?? [];
        var checks = report?.Checks.ToArray() ?? [];
        for (var i = 0; i < l3Scopes.Length; i++)
        {
            var at = i;
            Add($"l3.{i}.scope", l3Scopes[i].Scope, text => l3Scopes[at] = l3Scopes[at] with { Scope = text });
        }
        for (var i = 0; i < checks.Length; i++)
        {
            var at = i;
            Add($"check.{i}.scope", checks[i].Scope, text => checks[at] = checks[at] with { Scope = text });
        }

        var translated = await StoredTranslations.ReadAsync(
            db,
            TranslationSources.Storefront,
            texts,
            Target,
            cancellationToken
        );
        if (translateMissing)
        {
            var missing = await StoredTranslations.MissingAsync(
                db,
                TranslationSources.Storefront,
                texts,
                Target,
                cancellationToken
            );
            if (missing.Length > 0 && !translator.Enabled)
                throw new SupplierException("TRANSLATION_NOT_CONFIGURED", 503);
            foreach (var key in missing)
            {
                calls++;
                try
                {
                    var result = await translator.TranslateSourceAsync(
                        TranslationSources.Storefront,
                        key,
                        texts[key],
                        Target,
                        cancellationToken
                    );
                    if (!string.Equals(result.Text.Trim(), texts[key].Trim(), StringComparison.Ordinal))
                        translated[key] = result.Text;
                }
                catch (AssistantException error) when (error.Code == "TRANSLATION_UNSUPPORTED")
                {
                    // e.g. Vietnamese typed without accents: keep this field as written.
                    logger.LogDebug("Storefront field {Field} cannot be machine-translated", key);
                }
                catch (AssistantException error) when (error.Code == "ASSISTANT_NOT_CONFIGURED")
                {
                    throw new SupplierException("TRANSLATION_NOT_CONFIGURED", 503);
                }
                catch (AssistantException)
                {
                    throw new SupplierException("TRANSLATION_UNAVAILABLE", 503);
                }
            }
        }
        foreach (var (key, text) in translated)
            setters[key](text);
        return (
            profile with
            {
                DescriptionEn = description,
                Storefront = storefront?.Deserialize<StorefrontContent>(JsonOptions),
                TrustReport = report is null ? null : report with { Checks = checks, L3Scopes = l3Scopes },
            },
            calls
        );
    }

    private static string? Text(JsonNode? node) =>
        node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}
