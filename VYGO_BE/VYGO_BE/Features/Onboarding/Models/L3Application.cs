namespace VYGO.Api.Features.Onboarding.Models;

public sealed class L3Application
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OwnerId { get; set; }
    public Guid SellerProfileId { get; set; }
    public Guid? PreviousId { get; set; }
    public int Revision { get; set; } = 1;
    public string State { get; set; } = "Draft";
    public string SnapshotJson { get; set; } = "{}";
    public string SnapshotHash { get; set; } = "";
    public string PolicyJson { get; set; } = "{}";
    public string ReviewJson { get; set; } = "{}";
    public Guid? BasicCaseId { get; set; }
    public Guid? CertificateCaseId { get; set; }
    public Guid? ReviewerId { get; set; }
    public Guid? ApproverId { get; set; }
    public Guid? GrantCaseId { get; set; }
    public DateTimeOffset? ValidUntil { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

public sealed class L3Evidence
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ApplicationId { get; set; }
    public Guid OwnerId { get; set; }
    public string Kind { get; set; } = "";
    public string Name { get; set; } = "";
    public string ContentType { get; set; } = "";
    public long Size { get; set; }
    public string Sha256 { get; set; } = "";
    public string ScanState { get; set; } = "Pending";
    public DateTimeOffset CreatedAt { get; set; }
}

// Append-only events also record reads/denials; never store file bodies or credentials.
public sealed class L3Event
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ApplicationId { get; set; }
    public Guid ActorId { get; set; }
    public string Action { get; set; } = "";
    public string Details { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class L3Command
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ActorId { get; set; }
    public Guid RequestKey { get; set; }
    public Guid ApplicationId { get; set; }
    public string Fingerprint { get; set; } = "";
}

public sealed class L3MfaSession
{
    public Guid SessionId { get; set; }
    public Guid UserId { get; set; }
    public string SecurityStamp { get; set; } = "";
    public DateTimeOffset VerifiedAt { get; set; }
}

public sealed class L3MfaUse
{
    public Guid UserId { get; set; }
    public string CodeHash { get; set; } = "";
    public DateTimeOffset UsedAt { get; set; }
}
