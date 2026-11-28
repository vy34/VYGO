using System.Text.Json;
using System.Text.RegularExpressions;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;

namespace VYGO.Api.Features.Onboarding.Services;

public static class CertificateVerificationPolicy
{
    public static IReadOnlyList<VYGO.Api.Features.Onboarding.Contracts.VerificationSourceResponse> BuiltInSources() =>
        new[]
        {
            ("GLOBALG.A.P.", new[] { "globalgap.org", "www.globalgap.org", "prod.osapiens.cloud" }),
            ("USDA Organic", new[] { "organic.ams.usda.gov", "apps.ams.usda.gov" }),
            ("EU TRACES", new[] { "webgate.ec.europa.eu" }),
            ("BRCGS", new[] { "directory.brcgs.com" }),
            ("IAF CertSearch", new[] { "iafcertsearch.org", "www.iafcertsearch.org" }),
            ("FDA", new[] { "www.access.fda.gov", "www.fda.gov", "www.accessdata.fda.gov" }),
        }
            .SelectMany(source =>
                source.Item2.Select(host => new VYGO.Api.Features.Onboarding.Contracts.VerificationSourceResponse(
                    host,
                    source.Item1,
                    true,
                    null
                ))
            )
            .ToArray();

    public const int ReviewFreshnessDays = 30;

    public static List<CertificateReviewEvidence> History(VerificationCase c) =>
        JsonSerializer.Deserialize<List<CertificateReviewEvidence>>(c.CertificateReviewsJson) ?? [];

    public static CertificateSource Source(string name)
    {
        var key = BusinessDocumentVerifier.Normalize(name).Replace(" ", "");
        if (key.Contains("fda"))
            return new("FDA food facility registration", "https://www.access.fda.gov/", true);
        if (key.Contains("globalgap"))
            return new("GLOBALG.A.P. Supply Chain Portal", "https://globalgap.org/supply-chain-portal/");
        if (key.Contains("usda"))
            return new("USDA Organic Integrity Database", "https://organic.ams.usda.gov/integrity/");
        if (key.Contains("euorganic"))
            return new(
                "EU TRACES",
                "https://webgate.ec.europa.eu/tracesnt/directory/publication/organic-operator/index"
            );
        if (key.Contains("brcgs"))
            return new("BRCGS Directory", "https://directory.brcgs.com/");
        if (key.StartsWith("iso"))
            return new("IAF CertSearch / certification body", "https://www.iafcertsearch.org/");
        return new("Issuing certification body", null);
    }

    public static bool ValidSourceUrl(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var uri)
        && uri.Scheme == "https"
        && uri.IsDefaultPort
        && uri.UserInfo == ""
        && uri.Fragment == ""
        && Uri.CheckHostName(uri.Host) == UriHostNameType.Dns
        && uri.Host.Contains('.')
        && !uri.Host.EndsWith(".localhost", StringComparison.OrdinalIgnoreCase);

    // A URL is a reference recorded by the reviewer, never fetched by the server.
    // Known schemes must use their registry or an explicitly configured issuer host.
    public static bool AllowedSource(string name, string url, IEnumerable<string> issuerHosts)
    {
        if (!ValidSourceUrl(url))
            return false;
        var host = new Uri(url).DnsSafeHost;
        var source = Source(name);
        var allowed = source.Name switch
        {
            "GLOBALG.A.P. Supply Chain Portal" => new[] { "globalgap.org", "www.globalgap.org", "prod.osapiens.cloud" },
            "USDA Organic Integrity Database" => new[] { "organic.ams.usda.gov", "apps.ams.usda.gov" },
            "EU TRACES" => new[] { "webgate.ec.europa.eu" },
            "BRCGS Directory" => new[] { "directory.brcgs.com" },
            "IAF CertSearch / certification body" => new[] { "iafcertsearch.org", "www.iafcertsearch.org" },
            "FDA food facility registration" => new[] { "www.access.fda.gov", "www.fda.gov", "www.accessdata.fda.gov" },
            _ => Array.Empty<string>(),
        };
        return allowed.Concat(issuerHosts).Any(candidate => host.Equals(candidate, StringComparison.OrdinalIgnoreCase));
    }

    public static string ComparableNumber(string number) =>
        Regex.Replace(BusinessDocumentVerifier.Normalize(number), "[^a-z0-9]", "");

    public static bool CanApprove(CertificateReviewEvidence? review, string fileId, string hash, DateTimeOffset now) =>
        review
            is {
                Outcome: "Verified",
                RegistryStatus: "Active",
                SourceChecked: true,
                IdentityChecked: true,
                ScopeChecked: true
            }
        && review.FileId == fileId
        && review.FileSha256 == hash
        && review.CheckedAt <= now
        && review.CheckedAt >= now.AddDays(-ReviewFreshnessDays)
        && (review.SourceHasNoExpiry && review.ValidUntil is null || review.ValidUntil >= now);

    public static DateTimeOffset EffectiveUntil(CertificateReviewEvidence review) =>
        review.ValidUntil ?? review.CheckedAt.AddDays(ReviewFreshnessDays);
}
