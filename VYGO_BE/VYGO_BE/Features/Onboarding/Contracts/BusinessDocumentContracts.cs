using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Onboarding.Contracts;

public sealed record BusinessRegistryEntry(string TaxId, string CompanyName, string Address, string SourceUrl);

public sealed record BusinessRegistryResult(string Status, BusinessRegistryEntry? Entry = null);

public sealed record DocumentOcrResult(string Status, string Text = "");

public sealed record BusinessFieldComparison(string Field, string? DocumentValue, string? RegistryValue, bool? Matches);

public sealed record BusinessDocumentCheck(
    string Status,
    string? TaxId,
    int? MatchPercent,
    DateTimeOffset CheckedAt,
    string? SourceUrl,
    IReadOnlyList<BusinessFieldComparison> Fields,
    BusinessIdentity? DocumentIdentity = null,
    BusinessIdentityComparison? Identity = null,
    BusinessAiEvidence? AiEvidence = null,
    string? ExtractedText = null
)
{
    public const string NotRegistrationDocument = "NotRegistrationDocument";

    public bool HasConfirmedIdentityMismatch =>
        Identity?.Fields.Any(field =>
            field.Matches == false
            && (field.Field is "taxId" or "companyName")
            && Fields.Any(registry => registry.Field == field.Field && registry.Matches == true)
        ) == true;
}

public sealed record BusinessIdentity(
    [StringLength(30)] string TaxId,
    [StringLength(200)] string CompanyName,
    [StringLength(500)] string Address
);

public sealed record BusinessIdentityField(string Field, string? DeclaredValue, string? DocumentValue, bool? Matches);

public sealed record BusinessIdentityComparison(string Status, IReadOnlyList<BusinessIdentityField> Fields);

public sealed record BusinessAiEvidence(int Page, string? TaxId, string? CompanyName, string? Address);

public sealed record BusinessAiReading(BusinessIdentity Identity, BusinessAiEvidence Evidence);

public sealed record BusinessDocumentProgress(string Stage);

public interface IDocumentOcr
{
    Task<DocumentOcrResult> ReadAsync(string privatePath, CancellationToken ct);
}

public interface IBusinessDocumentAi
{
    bool Enabled { get; }
    Task<BusinessAiReading?> ReadAsync(string privatePath, int page, CancellationToken ct);
}

public interface IBusinessRegistryLookup
{
    Task<BusinessRegistryResult> FindAsync(string taxId, CancellationToken ct, string? companyName = null);
}

public interface IBusinessDocumentVerifier
{
    Task<BusinessDocumentCheck> CheckAsync(
        Guid owner,
        Guid attachmentId,
        CancellationToken ct,
        BusinessIdentity? identity = null,
        bool rescan = false,
        bool extractOnly = false
    );
    Task<BusinessDocumentProgress> ProgressAsync(Guid owner, Guid attachmentId, CancellationToken ct);
}
