using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Assistant.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Assistant.Services;

/// <summary>Reads stored machine translations without calling any translator, so pages never wait on one.</summary>
public static class StoredTranslations
{
    /// <summary>
    /// Returns, per source id, the stored translation of the given source text into <paramref name="target"/>.
    /// A translation is only returned while its source text is unchanged and it actually differs from the source.
    /// </summary>
    public static async Task<Dictionary<string, string>> ReadAsync(
        VygoDbContext db,
        string kind,
        IReadOnlyDictionary<string, string> sources,
        string target,
        CancellationToken ct
    )
    {
        var result = new Dictionary<string, string>();
        if (sources.Count == 0)
            return result;
        var ids = sources.Keys.ToArray();
        var rows = await db.Set<MessageTranslation>()
            .AsNoTracking()
            .Where(x => x.SourceKind == kind && x.Target == target && ids.Contains(x.SourceId))
            .Select(x => new
            {
                x.SourceId,
                x.SourceHash,
                x.Text,
            })
            .ToListAsync(ct);
        foreach (var row in rows)
            if (
                sources.TryGetValue(row.SourceId, out var source)
                && row.SourceHash == ChatTranslationService.Hash(source)
                && !string.Equals(row.Text.Trim(), source.Trim(), StringComparison.Ordinal)
            )
                result[row.SourceId] = row.Text;
        return result;
    }

    /// <summary>Source ids whose current text has no up-to-date stored translation.</summary>
    public static async Task<string[]> MissingAsync(
        VygoDbContext db,
        string kind,
        IReadOnlyDictionary<string, string> sources,
        string target,
        CancellationToken ct
    )
    {
        if (sources.Count == 0)
            return [];
        var ids = sources.Keys.ToArray();
        var stored = await db.Set<MessageTranslation>()
            .AsNoTracking()
            .Where(x => x.SourceKind == kind && x.Target == target && ids.Contains(x.SourceId))
            .Select(x => new { x.SourceId, x.SourceHash })
            .ToDictionaryAsync(x => x.SourceId, x => x.SourceHash, ct);
        return sources
            .Where(x => !stored.TryGetValue(x.Key, out var hash) || hash != ChatTranslationService.Hash(x.Value))
            .Select(x => x.Key)
            .ToArray();
    }
}
