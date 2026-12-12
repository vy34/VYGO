using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed partial class OnboardingService(
    VygoDbContext db,
    IConfiguration configuration,
    TimeProvider clock
)
    : IOnboardingService
{
    private DateTimeOffset Now => clock.GetUtcNow();
    private string StorageRoot =>
        Path.GetFullPath(
            configuration["Documents:StoragePath"] ?? Path.Combine(Directory.GetCurrentDirectory(), "private-documents")
        );

    private static string Text(JsonElement e, string key) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String
            ? v.GetString()!.Trim()
            : "";

    private static JsonElement Obj(JsonElement e, string key) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(key, out var v) ? v : default;

    private static JsonElement[] Items(JsonElement e, string key) =>
        Obj(e, key).ValueKind == JsonValueKind.Array ? Obj(e, key).EnumerateArray().ToArray() : [];

    private static bool Flag(JsonElement e, string key) => Obj(e, key).ValueKind == JsonValueKind.True;

    private static void Require(bool condition, string code = "PROFILE_INVALID")
    {
        if (!condition)
            throw new OnboardingException(code);
    }

    private static JsonElement Json(string value) => JsonSerializer.Deserialize<JsonElement>(value);

    private static bool Email(string value) =>
        value.Length <= 254 && Regex.IsMatch(value, @"^[^\s@]+@[^\s@]+\.[^\s@]+$");

    private static bool Website(string value) =>
        value == ""
        || (
            Uri.TryCreate(value, UriKind.Absolute, out var uri)
            && uri.Scheme is "http" or "https"
            && uri.Host.Contains('.')
        );

    private static bool Positive(string value, out decimal number) =>
        decimal.TryParse(value, NumberStyles.Float, CultureInfo.InvariantCulture, out number)
        && number > 0
        && number <= 1_000_000_000;

    private static OnboardingResponse Map(OnboardingRecord r) =>
        new(r.Role, Json(r.DraftJson), r.Completed, r.UpdatedAt, Convert.ToBase64String(r.RowVersion));

    internal static VerificationResponse Map(VerificationCase c, bool internalNotes = false)
    {
        var history = CertificateVerificationPolicy.History(c);
        return new(
            c.Id,
            c.SellerProfileId,
            Text(Obj(Json(c.SnapshotJson), "company"), "companyName"),
            c.RequestedLevel,
            c.Status,
            Json(c.SnapshotJson),
            c.CreatedAt,
            c.ValidUntil,
            Convert.ToBase64String(c.RowVersion),
            c.Decisions.OrderBy(x => x.CreatedAt)
                .Select(d => new DecisionResponse(
                    d.ActorType,
                    d.Action,
                    d.Reason,
                    internalNotes ? d.SourceNotes : "",
                    d.PreviousLevel,
                    d.ResultingLevel,
                    d.CreatedAt
                ))
                .ToArray(),
            internalNotes ? history : [],
            history
                .GroupBy(r => r.CertificateId)
                .Select(g => g.Last())
                .Select(r => new CertificateVerificationStatus(
                    r.CertificateId,
                    r.Outcome,
                    r.CheckedAt,
                    CertificateVerificationPolicy.EffectiveUntil(r)
                ))
                .ToArray()
        );
    }

    public async Task<IReadOnlyList<OnboardingResponse>> GetAsync(Guid owner, CancellationToken ct) =>
        (await db.OnboardingRecords.AsNoTracking().Where(x => x.OwnerId == owner).ToListAsync(ct))
            .Select(Map)
            .ToArray();

    private async Task<OnboardingRecord> DraftAsync(
        Guid owner,
        string role,
        SaveOnboardingRequest request,
        CancellationToken ct
    )
    {
        Require(role is "Buyer" or "Seller");
        Require(
            request.Draft.ValueKind == JsonValueKind.Object && request.Draft.GetRawText().Length <= 200_000,
            "DRAFT_INVALID"
        );
        var record = await db.OnboardingRecords.SingleOrDefaultAsync(x => x.OwnerId == owner && x.Role == role, ct);
        if (record is null)
        {
            Require(string.IsNullOrEmpty(request.ExpectedVersion), "PROFILE_CHANGED");
            record = new OnboardingRecord { OwnerId = owner, Role = role };
            db.OnboardingRecords.Add(record);
        }
        else
        {
            if (request.ExpectedVersion != Convert.ToBase64String(record.RowVersion))
                throw new OnboardingException("PROFILE_CHANGED", 409);
        }
        return record;
    }

    private async Task Persist(CancellationToken ct)
    {
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new OnboardingException("PROFILE_CHANGED", 409);
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 })
        {
            throw new OnboardingException("PROFILE_CHANGED", 409);
        }
    }

    public async Task<OnboardingResponse> SaveAsync(
        Guid owner,
        string role,
        SaveOnboardingRequest request,
        CancellationToken ct
    )
    {
        var record = await DraftAsync(owner, role, request, ct);
        if (role == "Seller" && record.Completed && CertificateLibraryIds(request.Draft) is { } library)
        {
            var pending = await PendingCertificateCases().Where(c => c.OwnerId == owner).ToListAsync(ct);
            foreach (var current in pending)
                WithdrawRemovedCertificates(current, library);
        }
        record.DraftJson = request.Draft.GetRawText();
        record.UpdatedAt = Now;
        await Persist(ct);
        return Map(record);
    }
}
