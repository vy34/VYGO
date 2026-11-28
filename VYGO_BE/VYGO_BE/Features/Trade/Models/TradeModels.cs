using VYGO.Api.Features.Suppliers.Models;

namespace VYGO.Api.Features.Trade.Models;

public sealed class MemberAccount
{
    public Guid OwnerId { get; set; }
    public DateTimeOffset? MemberUntil { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

public sealed class MembershipEvent
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OwnerId { get; set; }
    public string Action { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class Rfq
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BuyerId { get; set; }
    public Guid SellerProfileId { get; set; }
    public SellerProfile Seller { get; set; } = null!;
    public Guid RequestKey { get; set; }
    public string RequestFingerprint { get; set; } = "";
    public string BuyerName { get; set; } = "";
    public string SellerName { get; set; } = "";
    public string Subject { get; set; } = "";
    public string Kind { get; set; } = "Quotation";
    public string Message { get; set; } = "";
    public string ItemsJson { get; set; } = "[]";
    public string TermsJson { get; set; } = "";
    public string Number { get; set; } = "";
    public int Revision { get; set; } = 1;
    public DateTimeOffset? SubmittedAt { get; set; }
    public string Status { get; set; } = "Submitted";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
    public List<RfqEvent> Events { get; set; } = [];
}

public sealed class RfqSnapshot
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RfqId { get; set; }
    public int Revision { get; set; }
    public string Subject { get; set; } = "";
    public string Message { get; set; } = "";
    public string ItemsJson { get; set; } = "[]";
    public string TermsJson { get; set; } = "";
    public DateTimeOffset PublishedAt { get; set; }
}

public sealed class RfqCommand
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ActorId { get; set; }
    public Guid Key { get; set; }
    public Guid RfqId { get; set; }
    public string Fingerprint { get; set; } = "";
}

public sealed class RfqAttachment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RfqId { get; set; }
    public string Name { get; set; } = "";
    public string ContentType { get; set; } = "";
    public byte[] Content { get; set; } = [];
}

public sealed class RfqEvent
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid RfqId { get; set; }
    public Rfq Rfq { get; set; } = null!;
    public Guid ActorId { get; set; }
    public string ActorRole { get; set; } = "";
    public string Action { get; set; } = "";
    public string Message { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}
