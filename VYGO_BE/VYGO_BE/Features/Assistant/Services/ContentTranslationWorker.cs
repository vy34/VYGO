using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Assistant.Contracts;
using VYGO.Api.Features.Assistant.Models;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Catalog.Services;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Suppliers.Services;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Assistant.Services;

/// <summary>Wakes <see cref="ContentTranslationWorker"/> right after a seller saves a product or storefront.</summary>
public sealed class ContentTranslationSignal
{
    private readonly SemaphoreSlim signal = new(0, 1);

    public void Notify()
    {
        try
        {
            signal.Release();
        }
        catch (SemaphoreFullException)
        {
            // Already signalled; one pass picks up every pending change.
        }
    }

    public Task<bool> WaitAsync(TimeSpan timeout, CancellationToken ct) => signal.WaitAsync(timeout, ct);
}

/// <summary>
/// Pre-translates public Vietnamese content into English in the background — product names and descriptions the
/// seller left without an English version, and storefront texts — so foreign visitors read stored translations and
/// pages never wait on a translator. Runs after each seller save and every few minutes; a translator outage only
/// delays translations. Disable with <c>Assistant:PretranslateContent=false</c>.
/// </summary>
public sealed class ContentTranslationWorker(
    IServiceScopeFactory scopes,
    ContentTranslationSignal signal,
    IConfiguration configuration,
    TimeProvider clock,
    ILogger<ContentTranslationWorker> logger
) : BackgroundService
{
    private const string Target = "en";
    private const int MaxTranslationsPerPass = 40;
    private const int PageSize = 200;
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan BusyInterval = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan FailureInterval = TimeSpan.FromMinutes(2);

    // Texts the translator refused (e.g. Vietnamese typed without accents); not retried until the API restarts.
    private readonly HashSet<string> unsupported = [];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!configuration.GetValue("Assistant:PretranslateContent", true))
            return;
        // Content changed since this time is (re)checked; null means a full scan (first pass after start-up).
        DateTimeOffset? since = null;
        while (!stoppingToken.IsCancellationRequested)
        {
            var started = clock.GetUtcNow();
            var wait = Interval;
            try
            {
                var outcome = await RunOnceAsync(since, stoppingToken);
                if (outcome == PassOutcome.Complete)
                    since = started.AddMinutes(-1);
                else if (outcome == PassOutcome.MoreWork)
                    wait = BusyInterval;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (AssistantException error)
            {
                logger.LogWarning("Content pre-translation paused: translator returned {Code}.", error.Code);
                wait = FailureInterval;
            }
            catch (SupplierException error)
            {
                logger.LogWarning("Content pre-translation paused: {Code}.", error.Code);
                wait = FailureInterval;
            }
            catch (Exception error)
            {
                logger.LogError(error, "Content pre-translation failed; retrying later.");
                wait = FailureInterval;
            }
            try
            {
                await signal.WaitAsync(wait, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    public enum PassOutcome
    {
        /// <summary>Everything changed since the watermark is translated.</summary>
        Complete,

        /// <summary>The per-pass budget ran out; continue shortly.</summary>
        MoreWork,

        /// <summary>No translator is configured.</summary>
        Disabled,
    }

    /// <summary>One pass over content changed since <paramref name="since"/> (all content when null).</summary>
    public async Task<PassOutcome> RunOnceAsync(DateTimeOffset? since, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var translator = scope.ServiceProvider.GetRequiredService<IChatTranslationService>();
        if (!translator.Enabled)
            return PassOutcome.Disabled;
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var budget = MaxTranslationsPerPass;

        // Products: every public text the seller left without an English version.
        var products = db.Products.AsNoTracking().Where(p => p.Status == ProductStatus.Published);
        if (since is { } changed)
            products = products.Where(p => p.UpdatedAt >= changed);
        for (var skip = 0; ; skip += PageSize)
        {
            var page = await products
                .OrderBy(p => p.Id)
                .Skip(skip)
                .Take(PageSize)
                .Select(p => new Product
                {
                    Id = p.Id,
                    NameVi = p.NameVi,
                    NameEn = p.NameEn,
                    DescriptionVi = p.DescriptionVi,
                    DescriptionEn = p.DescriptionEn,
                    Packaging = p.Packaging,
                    ContentJson = p.ContentJson,
                })
                .ToListAsync(ct);
            if (page.Count == 0)
                break;
            var sources = page.SelectMany(ProductTranslation.Sources).ToDictionary(x => x.Key, x => x.Value);
            foreach (
                var id in await StoredTranslations.MissingAsync(db, TranslationSources.Product, sources, Target, ct)
            )
            {
                var key = ChatTranslationService.Hash(sources[id]);
                if (unsupported.Contains(key))
                    continue;
                if (budget-- <= 0)
                    return PassOutcome.MoreWork;
                try
                {
                    await translator.TranslateSourceAsync(TranslationSources.Product, id, sources[id], Target, ct);
                }
                catch (AssistantException error) when (error.Code == "TRANSLATION_UNSUPPORTED")
                {
                    unsupported.Add(key);
                }
            }
        }

        // Storefronts (with their public verification scopes): only missing fields are translated and stored.
        var suppliers = scope.ServiceProvider.GetRequiredService<SupplierTranslationService>();
        var profiles = scope.ServiceProvider.GetRequiredService<ISupplierService>();
        var published = db.SellerProfiles.AsNoTracking().Where(x => x.Status == SellerProfileStatus.Published);
        if (since is { } updated)
            published = published.Where(x => x.UpdatedAt >= updated);
        for (var skip = 0; ; skip += 20)
        {
            var page = await published.OrderBy(x => x.Id).Skip(skip).Take(20).Select(x => x.Id).ToListAsync(ct);
            if (page.Count == 0)
                break;
            foreach (var id in page)
            {
                if (budget <= 0)
                    return PassOutcome.MoreWork;
                if (await profiles.GetAsync(id, ct) is { } profile)
                    budget -= await suppliers.PrepareAsync(profile, ct);
            }
        }
        return PassOutcome.Complete;
    }
}
