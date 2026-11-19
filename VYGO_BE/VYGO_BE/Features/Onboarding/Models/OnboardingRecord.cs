namespace VYGO.Api.Features.Onboarding.Models;

public sealed class OnboardingRecord
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OwnerId { get; set; }
    public string Role { get; set; } = "";
    public string DraftJson { get; set; } = "{}";
    public bool Completed { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

public sealed class PrivateAttachment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OwnerId { get; set; }
    public string Name { get; set; } = "";
    public string ContentType { get; set; } = "";
    public long Size { get; set; }
    public string Sha256 { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class VerificationCase
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OwnerId { get; set; }
    public Guid SellerProfileId { get; set; }
    public int RequestedLevel { get; set; }
    public string Status { get; set; } = "Submitted";
    public string SnapshotJson { get; set; } = "{}";
    public string CertificateReviewsJson { get; set; } = "[]";
    public string PolicyVersion { get; set; } = "2026-11-11-admin-l1";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ValidUntil { get; set; }
    public byte[] RowVersion { get; set; } = [];
    public List<VerificationDecision> Decisions { get; set; } = [];
}

public sealed class VerificationDecision
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid CaseId { get; set; }
    public VerificationCase Case { get; set; } = null!;
    public Guid? AdminId { get; set; }
    public string ActorType { get; set; } = "System";
    public string Action { get; set; } = "Approve";
    public string Reason { get; set; } = "";
    public string SourceNotes { get; set; } = "";
    public int PreviousLevel { get; set; }
    public int ResultingLevel { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
