using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed record MembershipResponse(
    string Plan,
    bool Demo,
    DateTimeOffset? ValidUntil,
    int RfqUsed,
    int RfqLimit,
    int MatchingLimit,
    bool AdvancedMatching,
    string Period
);

public sealed class ActivateMemberRequest
{
    public bool ConfirmDemo { get; init; }
}

public sealed class RfqItemRequest
{
    public Guid? ProductId { get; init; }

    [Required, StringLength(200, MinimumLength = 2)]
    public string Name { get; init; } = "";

    [Range(typeof(decimal), "0.001", "1000000000")]
    public decimal Quantity { get; init; }

    [Required, RegularExpression("^(kg|tons|containers|pieces|boxes)$")]
    public string Unit { get; init; } = "tons";

    [StringLength(1000)]
    public string Specifications { get; init; } = "";
}

public sealed class CreateRfqRequest
{
    public RfqTerms? Terms { get; init; }

    [RegularExpression("^(Quotation|Sample)$")]
    public string Kind { get; init; } = "Quotation";
    public Guid SellerId { get; init; }
    public Guid RequestKey { get; init; }

    [Required, StringLength(200, MinimumLength = 3)]
    public string Subject { get; init; } = "";

    [Required, StringLength(3000, MinimumLength = 10)]
    public string Message { get; init; } = "";

    [Required, MinLength(1), MaxLength(20)]
    public RfqItemRequest[] Items { get; init; } = [];
}

public sealed class RfqActionRequest
{
    public Guid RequestKey { get; init; }

    [Required]
    public string ExpectedVersion { get; init; } = "";

    [Required, RegularExpression("^(Submit|Respond|Message|Decline|Cancel|Close|ConfirmFulfillment)$")]
    public string Action { get; init; } = "";

    [Required, StringLength(3000, MinimumLength = 3)]
    public string Message { get; init; } = "";
}

public sealed record RfqEventResponse(string ActorRole, string Action, string Message, DateTimeOffset CreatedAt);

public sealed record RfqResponse(
    Guid Id,
    Guid SellerId,
    string BuyerName,
    string SellerName,
    string Subject,
    string Message,
    IReadOnlyList<RfqItemRequest> Items,
    string Status,
    string Version,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    IReadOnlyList<RfqEventResponse> Events,
    bool IsBuyer
)
{
    public string Kind { get; init; } = "Quotation";
    public RfqTerms? Terms { get; init; }
    public bool HasCommercialDocuments { get; init; }
    public bool HasSentQuotation { get; init; }
    public Guid? QuotationId { get; init; }
    public string Number { get; init; } = "";
    public int Revision { get; init; } = 1;
    public DateTimeOffset? SubmittedAt { get; init; }
    public IReadOnlyList<string> AllowedActions { get; init; } = [];
    public IReadOnlyList<RfqSnapshotResponse> Versions { get; init; } = [];
    public IReadOnlyList<RfqFileResponse> Files { get; init; } = [];
}

public sealed record RfqSnapshotResponse(
    int Revision,
    string Subject,
    string Message,
    RfqItemRequest[] Items,
    RfqTerms? Terms,
    DateTimeOffset PublishedAt
);

public sealed record RfqFileResponse(Guid Id, string Name);

public sealed class DraftRfqLine
{
    public Guid? ProductId { get; init; }

    [StringLength(200)]
    public string Name { get; init; } = "";

    [RegularExpression("^(kg|tons|containers|pieces|boxes)$")]
    public string Unit { get; init; } = "kg";

    [Range(typeof(decimal), "0", "1000000000")]
    public decimal Quantity { get; init; }

    [StringLength(1000)]
    public string Specifications { get; init; } = "";
}

public sealed class SaveRfqDraftRequest
{
    public Guid RequestKey { get; init; }
    public string ExpectedVersion { get; init; } = "";
    public Guid SellerId { get; init; }

    [RegularExpression("^(Quotation|Sample)$")]
    public string Kind { get; init; } = "Quotation";

    [StringLength(200)]
    public string Subject { get; init; } = "";

    [StringLength(3000)]
    public string Message { get; init; } = "";

    [MaxLength(20)]
    public DraftRfqLine[] Items { get; init; } = [];
    public RfqTerms Terms { get; init; } = new();
    public bool PublishRevision { get; init; }
}

public sealed class RfqTerms
{
    [RegularExpression("^(Domestic|International)$")]
    public string Market { get; init; } = "Domestic";

    [RegularExpression("^(|VND|USD|EUR)$")]
    public string Currency { get; init; } = "";

    [StringLength(500)]
    public string Destination { get; init; } = "";

    [StringLength(200)]
    public string DeliveryMethod { get; init; } = "";
    public DateOnly? NeededOn { get; init; }
    public DateTimeOffset? ResponseDeadline { get; init; }

    [StringLength(1000)]
    public string PaymentTerms { get; init; } = "";

    [StringLength(1000)]
    public string Packaging { get; init; } = "";

    [StringLength(1000)]
    public string SampleRequirements { get; init; } = "";

    [StringLength(3)]
    public string Incoterm { get; init; } = "";

    [StringLength(300)]
    public string IncotermPlace { get; init; } = "";

    [StringLength(200)]
    public string ContactName { get; init; } = "";

    [StringLength(200)]
    public string ContactEmail { get; init; } = "";
}

public sealed record RfqPage(IReadOnlyList<RfqResponse> Items, int Page, int TotalPages, int TotalCount);

public sealed record MatchReason(string Code, string Value, bool Reviewed = false);

public sealed record MatchResponse(
    Guid SellerId,
    string Name,
    string Province,
    int TrustLevel,
    int Score,
    string? ReviewedScope,
    DateTimeOffset? ValidUntil,
    IReadOnlyList<MatchReason> Reasons,
    IReadOnlyList<string> Warnings
)
{
    public string? AvatarDataUrl { get; init; }
    public string L3Match { get; init; } = "None";
    public int ActiveL3ScopeCount { get; init; }
}

public sealed record MatchingResponse(
    IReadOnlyList<MatchResponse> Items,
    int TotalCount,
    int Limit,
    bool Advanced,
    string PolicyVersion,
    string Category,
    int MinimumLevel
)
{
    public IReadOnlyList<string> Categories { get; init; } = [Category];
    public bool RequireVerifiedL3Scope { get; init; }
    /// <summary>Suppliers matching the buyer's saved criteria before the membership limit is applied.</summary>
    public int SavedCriteriaTotalCount { get; init; } = TotalCount;
}

public sealed class TradeException(string code, int status = 400) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}

public sealed record RfqColumnFilters(
    string? Number = null,
    string? Partner = null,
    string? Subject = null,
    DateTimeOffset? CreatedFrom = null,
    DateTimeOffset? CreatedBefore = null,
    string? Item = null,
    string? Currency = null
);

public interface ITradeService
{
    Task<BuyerSourcingRequestPage> BuyerSourcingRequestsAsync(Guid buyer, int page, int months, CancellationToken ct);
    Task<BuyerSourcingRequestDetail> BuyerSourcingDetailAsync(Guid buyer, Guid id, CancellationToken ct);
    Task<SourcingRequestSummary> OpenSourcingAsync(Guid buyer, OpenSourcingRequest request, CancellationToken ct);
    Task<SourcingRequestSummary> CloseSourcingAsync(Guid buyer, Guid id, CancellationToken ct);
    Task<SellerSourcingOpportunityPage> SellerSourcingOpportunitiesAsync(
        Guid seller,
        int page,
        Guid? id,
        CancellationToken ct
    );
    Task<Guid> SendSourcingProposalAsync(Guid seller, Guid id, SourcingProposalRequest request, CancellationToken ct);
    Task<SourcingInvitation> CreateSourcingRfqDraftAsync(Guid buyer, Guid id, Guid proposalId, CancellationToken ct);
    Task RequireActiveMemberAsync(Guid owner, CancellationToken ct);
    Task<IReadOnlyList<MemberFollowUp>> UnquotedRfqFollowUpsAsync(Guid owner, CancellationToken ct);
    Task<MembershipResponse> MembershipAsync(Guid owner, CancellationToken ct);
    Task<MembershipResponse> ActivateAsync(Guid owner, ActivateMemberRequest request, CancellationToken ct);
    Task<MatchingResponse> MatchAsync(
        Guid buyer,
        CancellationToken ct,
        bool? requireVerifiedL3Scope = null,
        bool overview = false
    );
    Task<RfqResponse> CreateAsync(Guid buyer, CreateRfqRequest request, CancellationToken ct);
    Task<RfqPage> ListAsync(
        Guid owner,
        int page,
        CancellationToken ct,
        string? kind = null,
        string? status = null,
        string? search = null,
        RfqColumnFilters? columns = null
    );
    Task<RfqResponse> SaveDraftAsync(Guid owner, Guid? id, SaveRfqDraftRequest request, CancellationToken ct);
    Task<RfqFileResponse> UploadRfqAsync(
        Guid owner,
        Guid id,
        string name,
        string type,
        byte[] content,
        CancellationToken ct
    );
    Task<(string Name, string Type, byte[] Content)> RfqFileAsync(Guid owner, Guid id, Guid file, CancellationToken ct);
    Task<RfqResponse> GetAsync(Guid owner, Guid id, CancellationToken ct);
    Task<RfqResponse> ActAsync(Guid owner, Guid id, RfqActionRequest request, CancellationToken ct);
}
