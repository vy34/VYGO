using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Onboarding.Contracts;

public sealed record CertificateOcrReport(
    string Status,
    string FileSha256,
    DateTimeOffset CheckedAt,
    IReadOnlyDictionary<string, string> Fields,
    string Text
);

public sealed record CertificateSource(string Name, string? LookupUrl, bool RegistrationOnly = false);

public sealed record CertificateVerificationStatus(
    string CertificateId,
    string Outcome,
    DateTimeOffset CheckedAt,
    DateTimeOffset? ValidUntil
);

public sealed class CertificateReviewRequest
{
    [Required]
    public string ExpectedVersion { get; init; } = "";

    [Required, StringLength(100)]
    public string CertificateId { get; init; } = "";

    [Required, RegularExpression("^(Verified|Mismatch|NotFound|LookupUnavailable)$")]
    public string Outcome { get; init; } = "";

    [Required, StringLength(2000)]
    public string SourceUrl { get; init; } = "";

    [StringLength(200)]
    public string RecordId { get; init; } = "";

    [StringLength(200)]
    public string Number { get; init; } = "";

    [StringLength(200)]
    public string Issuer { get; init; } = "";

    [StringLength(200)]
    public string CompanyName { get; init; } = "";

    [StringLength(500)]
    public string Address { get; init; } = "";

    [StringLength(1000)]
    public string Scope { get; init; } = "";

    [Required, RegularExpression("^(Active|Suspended|Revoked|Expired|Unknown)$")]
    public string RegistryStatus { get; init; } = "Unknown";
    public DateTimeOffset? ValidUntil { get; init; }
    public bool SourceHasNoExpiry { get; init; }

    [Required, StringLength(200)]
    public string EvidenceFileId { get; init; } = "";

    [Required, StringLength(2000, MinimumLength = 10)]
    public string Notes { get; init; } = "";
    public bool SourceChecked { get; init; }
    public bool IdentityChecked { get; init; }
    public bool ScopeChecked { get; init; }
}

// Append-only history bound to an immutable submitted case and original file hash.
public sealed record CertificateReviewEvidence(
    Guid Id,
    string CertificateId,
    string FileId,
    string FileSha256,
    string Outcome,
    string Method,
    string SourceUrl,
    string RecordId,
    string Number,
    string Issuer,
    string CompanyName,
    string Address,
    string Scope,
    string RegistryStatus,
    DateTimeOffset? ValidUntil,
    bool SourceHasNoExpiry,
    AttachmentResponse EvidenceFile,
    string EvidenceSha256,
    string Notes,
    bool SourceChecked,
    bool IdentityChecked,
    bool ScopeChecked,
    Guid ReviewerId,
    DateTimeOffset CheckedAt,
    CertificateOcrReport Ocr
);

public interface ICertificateVerificationService
{
    Task<CertificateOcrReport> ReadAsync(Guid actor, bool admin, Guid attachmentId, CancellationToken ct);
    Task<VerificationResponse> ReviewAsync(
        Guid admin,
        Guid caseId,
        CertificateReviewRequest request,
        CancellationToken ct
    );
}
