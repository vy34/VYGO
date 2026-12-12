using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class L3Service(
    VygoDbContext db,
    IConfiguration config,
    TimeProvider clock,
    IOnboardingService onboarding,
    L3SecurityService security,
    IL3EvidenceStore store,
    IL3EvidenceScanner scanner,
    IHostEnvironment environment
)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly string[] Active =
    [
        "Draft",
        "Submitted",
        "UnderReview",
        "ReadyForApproval",
        "ChangesRequested",
    ];
    private DateTimeOffset Now => clock.GetUtcNow();
    private DateOnly Today => DateOnly.FromDateTime(Now.UtcDateTime);
    private bool Enabled => config.GetValue("L3:Enabled", true);
    private bool PolicyApproved => config.GetValue("L3:PolicyApproved", false);
    private bool ScanRequired => config.GetValue("L3:ScanRequired", true);
    private bool StorageReady =>
        store.ProductionReady
        || (
            store is LocalL3EvidenceStore
            && environment.IsDevelopment()
            && config.GetValue("L3:AllowLocalIssuance", false)
        );
    private bool Ready => Enabled && PolicyApproved && StorageReady && (!ScanRequired || scanner.Configured);

    private bool EvidenceUsable(string state) => state == "Clean" || (!ScanRequired && state == "Pending");

    private string DisplayScanState(string state) => !ScanRequired && state == "Pending" ? "Skipped" : state;

    private L3Policy Policy =>
        new(
            (config["L3:PolicyVersion"] ?? "vygo-l3") + ":scoped-v2",
            Math.Clamp(config.GetValue("L3:TradeAgeMonths", 24), 1, 120),
            Math.Clamp(config.GetValue("L3:ReferenceAgeDays", 90), 1, 365),
            Math.Clamp(config.GetValue("L3:GrantMonths", 12), 1, 12)
        );

    private static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Json);

    private static T Read<T>(string value) => JsonSerializer.Deserialize<T>(value, Json)!;

    private static string Hash(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes));

    private static void Require(bool condition, string code, int status = 400, string? field = null)
    {
        if (!condition)
            throw new OnboardingException(code, status) { Field = field };
    }

    private void Event(L3Application app, Guid actor, string action, string details = "") =>
        db.Add(
            new L3Event
            {
                ApplicationId = app.Id,
                ActorId = actor,
                Action = action,
                Details = details,
                CreatedAt = Now,
            }
        );

    private async Task<SellerProfile> Profile(Guid actor, CancellationToken ct) =>
        await db.SellerProfiles.SingleOrDefaultAsync(x => x.OwnerUserId == actor, ct)
        ?? throw new OnboardingException("L3_SELLER_PROFILE_REQUIRED", 409);

    private IQueryable<VerificationCase> Valid(Guid owner) =>
        db.VerificationCases.Where(x =>
            x.OwnerId == owner && x.Status == "Approved" && (x.ValidUntil == null || x.ValidUntil > Now)
        );

    private async Task<(VerificationCase Basic, VerificationCase Certificate)> Bases(Guid owner, CancellationToken ct)
    {
        var cases = await Valid(owner)
            .Where(x => x.RequestedLevel == 1 || x.RequestedLevel == 2)
            .OrderByDescending(x => x.CreatedAt)
            .ToListAsync(ct);
        foreach (var cert in cases.Where(x => x.RequestedLevel == 2))
        {
            var basic = cases.FirstOrDefault(x =>
                x.RequestedLevel == 1 && SameIdentity(x.SnapshotJson, cert.SnapshotJson)
            );
            if (basic is not null)
                return (basic, cert);
        }
        throw new OnboardingException("L3_VALID_L1_L2_REQUIRED", 409);
    }

    private static bool SameIdentity(string left, string right)
    {
        var l = JsonNode.Parse(left);
        var r = JsonNode.Parse(right);
        return l?["license"]?["id"]?.ToString() == r?["license"]?["id"]?.ToString()
            && new[] { "companyName", "taxId", "address", "businessType" }.All(k =>
                l?["company"]?[k]?.ToString() == r?["company"]?[k]?.ToString()
            );
    }
}
