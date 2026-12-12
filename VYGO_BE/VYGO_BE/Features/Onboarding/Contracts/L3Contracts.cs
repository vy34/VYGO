using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Onboarding.Contracts;

public sealed record L3Policy(string Version, int TradeAgeMonths, int ReferenceAgeDays, int GrantMonths);

public sealed record L3Draft
{
    [StringLength(30)]
    public string Category { get; init; } = "";

    [StringLength(20)]
    public string TradeType { get; init; } = "Export";

    [StringLength(20)]
    public string Source { get; init; } = "External";
    public Guid? OrderId { get; init; }
    public Guid? AgreementId { get; init; }
    public Guid? DeliveryProofId { get; init; }

    [StringLength(200)]
    public string PartnerCompany { get; init; } = "";

    [StringLength(2)]
    public string Country { get; init; } = "";

    [StringLength(200)]
    public string ContactName { get; init; } = "";

    [StringLength(200)]
    public string ContactRole { get; init; } = "";

    [StringLength(254)]
    public string ContactEmail { get; init; } = "";

    [StringLength(500)]
    public string PartnerWebsite { get; init; } = "";

    [StringLength(200)]
    public string TradeReference { get; init; } = "";
    public DateOnly? TradeDate { get; init; }

    [StringLength(1000)]
    public string Scope { get; init; } = "";
    public Guid? BillOfLadingId { get; init; }
    public Guid? CertificateOfOriginId { get; init; }
    public bool Consent { get; init; }
}

public sealed class L3Mutation
{
    public Guid RequestKey { get; init; }

    [StringLength(100)]
    public string ExpectedVersion { get; init; } = "";
    public L3Draft? Draft { get; init; }

    [StringLength(2000)]
    public string Reason { get; init; } = "";
    public L3ReferenceReview? Review { get; init; }
    public DateOnly? ValidUntil { get; init; }
}

public sealed record L3ReferenceReview
{
    [RegularExpression("^(Matched|Mismatch|Insufficient)?$")]
    public string IdentityResult { get; init; } = "";

    [RegularExpression("^(Matched|Mismatch|Insufficient)?$")]
    public string TradeResult { get; init; } = "";

    [RegularExpression("^(Matched|Mismatch|Insufficient)?$")]
    public string ScopeResult { get; init; } = "";

    [StringLength(2000)]
    public string DiscrepancyNotes { get; init; } = "";

    [StringLength(30)]
    public string VerifiedCategory { get; init; } = "";

    [StringLength(2)]
    public string VerifiedCountry { get; init; } = "";

    [StringLength(1000)]
    public string VerifiedScope { get; init; } = "";

    [StringLength(1000)]
    public string IndependentSource { get; init; } = "";

    [StringLength(500)]
    public string ContactChannel { get; init; } = "";

    [StringLength(200)]
    public string ConfirmedBy { get; init; } = "";

    [StringLength(100)]
    public string Method { get; init; } = "";

    [StringLength(2000)]
    public string Findings { get; init; } = "";
    public DateOnly? CheckedOn { get; init; }
    public Guid? EvidenceId { get; init; }
    public bool IdentityChecked { get; init; }
    public bool TradeChecked { get; init; }
    public bool ScopeChecked { get; init; }
}

public sealed record L3OrderOption(
    Guid Id,
    string Number,
    string BuyerName,
    string Destination,
    DateTimeOffset CompletedAt
);

public sealed record L3OrderPage(L3OrderOption[] Items, int TotalCount, int Page, int PageSize);

public sealed record L3OrderEvidence(
    Guid Id,
    string Number,
    string BuyerName,
    string Destination,
    string Market,
    DateTimeOffset CompletedAt,
    string[] Items,
    int ConfirmedDeliveries,
    bool OnHold
);

public sealed record L3Eligibility(
    bool Enabled,
    bool PolicyApproved,
    bool IssuanceReady,
    string[] Blockers,
    L3Policy Policy
)
{
    public L3ActiveApplication? ActiveApplication { get; init; }
}

public sealed record L3ActiveApplication(Guid Id, string State);

public sealed record L3EvidenceResponse(Guid Id, string Kind, string Name, string Type, long Size, string ScanState);

public sealed record L3EventResponse(string Action, string Details, DateTimeOffset CreatedAt);

public sealed record L3Row(
    Guid Id,
    string CompanyName,
    int Revision,
    string State,
    DateTimeOffset UpdatedAt,
    string Version,
    DateTimeOffset? ValidUntil
);

public sealed record L3Page(L3Row[] Items, int TotalCount, int Page, int PageSize);

public sealed record L3Detail(
    Guid Id,
    string CompanyName,
    int Revision,
    string State,
    string Version,
    L3Draft Draft,
    L3Policy? Policy,
    L3ReferenceReview? Review,
    Guid? ReviewerId,
    Guid? ApproverId,
    DateTimeOffset? ValidUntil,
    L3EvidenceResponse[] Evidence,
    L3EventResponse[] Events,
    string[] AllowedActions
)
{
    public DateTimeOffset UpdatedAt { get; init; }
    public L3OrderEvidence? OrderEvidence { get; init; }
    public string? GrantedScope { get; init; }
    public DateOnly? MaximumValidUntil { get; init; }
    public L3LegalIdentity? LegalIdentity { get; init; }
    public bool IssuanceReady { get; init; }
}

public sealed record L3LegalIdentity(string CompanyName, string TaxId, string Address);

public sealed class L3MfaRequest
{
    [StringLength(128)]
    public string Password { get; init; } = "";

    [StringLength(100)]
    public string Code { get; init; } = "";
    public bool RecoveryCode { get; init; }
}

public sealed record L3MfaStatus(bool Enabled, bool Recent, bool Reviewer, bool Approver);

public sealed record L3MfaSetup(string Key, string Uri);

public interface IL3EvidenceStore
{
    bool ProductionReady { get; }
    Task PutAsync(Guid id, byte[] bytes, CancellationToken ct);
    Task<byte[]> ReadAsync(Guid id, CancellationToken ct);
}

public interface IL3EvidenceScanner
{
    bool Configured { get; }
    Task<string> ScanAsync(byte[] bytes, CancellationToken ct);
}
