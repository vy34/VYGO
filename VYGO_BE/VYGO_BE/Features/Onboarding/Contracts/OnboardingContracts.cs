using System.ComponentModel.DataAnnotations;
using System.Text.Json;

namespace VYGO.Api.Features.Onboarding.Contracts;

public sealed class SaveOnboardingRequest
{
    public JsonElement Draft { get; init; }
    public string? ExpectedVersion { get; init; }
    public bool Confirmed { get; init; }
    public string[]? SelectedCertificateIds { get; init; }
    public bool? ProductEmailEnabled { get; init; }

    [RegularExpression("^(vi|en)$")]
    public string? ProductEmailLocale { get; init; }
}

public sealed class ReviewRequest
{
    [Required, RegularExpression("^(Approve|Reject|RequestChanges|Revoke)$")]
    public string Action { get; init; } = "";

    [Required, StringLength(2000, MinimumLength = 10)]
    public string Reason { get; init; } = "";

    [StringLength(4000)]
    public string SourceNotes { get; init; } = "";

    [Required]
    public string ExpectedVersion { get; init; } = "";
    public bool DocumentsChecked { get; init; }
    public bool IdentityChecked { get; init; }
    public bool ScopeChecked { get; init; }
}

public sealed record OnboardingResponse(
    string Role,
    JsonElement Draft,
    bool Completed,
    DateTimeOffset UpdatedAt,
    string Version
);

public sealed record AttachmentResponse(string Id, string Name, long Size, string Type);

public sealed record DecisionResponse(
    string ActorType,
    string Action,
    string Reason,
    string SourceNotes,
    int PreviousLevel,
    int ResultingLevel,
    DateTimeOffset CreatedAt
);

public sealed record VerificationResponse(
    Guid Id,
    Guid SellerProfileId,
    string CompanyName,
    int RequestedLevel,
    string Status,
    JsonElement Snapshot,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ValidUntil,
    string Version,
    IReadOnlyList<DecisionResponse> Decisions,
    IReadOnlyList<CertificateReviewEvidence>? CertificateReviews = null,
    IReadOnlyList<CertificateVerificationStatus>? CertificateStatuses = null
);

public sealed record CompletionResponse(
    OnboardingResponse Onboarding,
    int TrustLevel,
    VerificationResponse? Verification
);

public sealed record PrivateFile(byte[] Bytes, string Name, string ContentType);

public sealed class OnboardingException(string code, int status = 400) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}

public interface IOnboardingService
{
    Task<IReadOnlyList<OnboardingResponse>> GetAsync(Guid owner, CancellationToken ct);
    Task<OnboardingResponse> SaveAsync(Guid owner, string role, SaveOnboardingRequest request, CancellationToken ct);
    Task<CompletionResponse> CompleteAsync(
        Guid owner,
        string role,
        SaveOnboardingRequest request,
        CancellationToken ct
    );
    Task<AttachmentResponse> UploadAsync(
        Guid owner,
        string name,
        string contentType,
        byte[] bytes,
        CancellationToken ct
    );
    Task<PrivateFile> FileAsync(Guid owner, bool admin, Guid id, CancellationToken ct);
    Task<IReadOnlyList<VerificationResponse>> CasesAsync(Guid? owner, CancellationToken ct);
    Task<VerificationResponse> ReviewAsync(Guid admin, Guid id, ReviewRequest request, CancellationToken ct);
    Task ExpireAsync(CancellationToken ct);
}
