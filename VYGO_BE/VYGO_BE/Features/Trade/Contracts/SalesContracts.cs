using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed class SalesLineInput
{
    public Guid? SourceLineId { get; init; }
    public Guid? ProductId { get; init; }

    [Required, StringLength(200)]
    public string Name { get; init; } = "";

    [Required, RegularExpression("^(kg|tons|containers|pieces|boxes)$")]
    public string Unit { get; init; } = "kg";

    [StringLength(1000)]
    public string Specifications { get; init; } = "";

    [StringLength(100)]
    public string Lot { get; init; } = "";

    [StringLength(100)]
    public string Warehouse { get; init; } = "";

    [Range(typeof(decimal), "0.000001", "1000000000")]
    public decimal Quantity { get; init; }

    [Range(typeof(decimal), "0", "1000000000")]
    public decimal UnitPrice { get; init; }

    [Range(0, 100)]
    public decimal DiscountRate { get; init; }

    [RegularExpression("^(Unspecified|Rate|Exempt|NotDeclared)$")]
    public string TaxTreatment { get; init; } = "Rate";

    [StringLength(10)]
    public string TaxCode { get; init; } = "";

    [Range(0, 100)]
    public decimal TaxRate { get; init; }

    [Range(typeof(decimal), "0", "1000000000")]
    public decimal AcceptedQuantity { get; init; }

    [Range(typeof(decimal), "0", "1000000000")]
    public decimal RejectedQuantity { get; init; }
}

public sealed record ReserveQuotationNumberRequest(Guid RfqId, Guid RequestKey);

public sealed record ReserveContractNumberRequest(Guid SourceId, Guid RequestKey);

public sealed record SalesNumberResponse(Guid RequestKey, string Number);

public sealed class SaveSalesRequest
{
    [RegularExpression("^(Refund|Replacement)$")]
    public string ReturnTreatment { get; init; } = "Refund";
    public Guid? NumberReservationKey { get; init; }
    public Guid RequestKey { get; init; }
    public string ExpectedVersion { get; init; } = "";

    [RegularExpression(
        "^(Quotation|Contract|Order|Delivery|Issue|Receipt|Inspection|Invoice|Payment|Advance|Return|Credit|Refund)$"
    )]
    public string Kind { get; init; } = "Quotation";
    public Guid RfqId { get; init; }
    public Guid? SourceId { get; init; }
    public Guid? RelatedReturnId { get; init; }

    [MaxLength(20)]
    public Guid[] AdditionalSourceIds { get; init; } = [];

    [MaxLength(100)]
    public SalesAllocationInput[] Allocations { get; init; } = [];

    [RegularExpression("^(Domestic|International)$")]
    public string Market { get; init; } = "Domestic";

    [RegularExpression("^(VND|USD|EUR)$")]
    public string Currency { get; init; } = "VND";

    [Range(typeof(decimal), "0.000001", "1000000000")]
    public decimal? ExchangeRate { get; init; }
    public DateOnly? ExchangeRateDate { get; init; }

    [StringLength(200)]
    public string ExchangeRateSource { get; init; } = "";
    public DateTimeOffset? ValidUntil { get; init; }
    public DateOnly? EffectiveFrom { get; init; }
    public DateOnly? EffectiveUntil { get; init; }
    public DateOnly? NeededOn { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateOnly? ShipByOn { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? DeliveryMode { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public int? DeliveryLeadDays { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateOnly? QuotedDeliveryOn { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateOnly? RequestedDeliveryOn { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? LimitOrderQuantity { get; init; }

    [StringLength(500)]
    public string Destination { get; init; } = "";

    [StringLength(200)]
    public string DeliveryMethod { get; init; } = "";

    [StringLength(3)]
    public string Incoterm { get; init; } = "";

    [StringLength(300)]
    public string IncotermPlace { get; init; } = "";

    [StringLength(1000)]
    public string PaymentTerms { get; init; } = "";
    public PaymentScheduleTerms? PaymentScheduleTerms { get; init; }
    public DateOnly? PaymentDate { get; init; }

    [MaxLength(100)]
    public PaymentApplicationInput[] PaymentApplications { get; init; } = [];

    [StringLength(1000)]
    public string Packaging { get; init; } = "";

    [StringLength(3000)]
    public string Notes { get; init; } = "";

    [StringLength(3000)]
    public string InternalNotes { get; init; } = "";

    [StringLength(3000)]
    public string ActionMessage { get; init; } = "";

    [StringLength(200)]
    public string ExternalReference { get; init; } = "";

    [StringLength(200)]
    public string Issuer { get; init; } = "";

    [Range(typeof(decimal), "0", "1000000000000000")]
    public decimal DocumentDiscount { get; init; }

    [Range(typeof(decimal), "0", "1000000000000000")]
    public decimal Fee { get; init; }

    [Range(0, 100)]
    public decimal FeeTaxRate { get; init; }

    [Range(typeof(decimal), "0", "1000000000000000")]
    public decimal PaidAmount { get; init; }

    [RegularExpression("^(Sequential|All|Any)$")]
    public string ApprovalMode { get; init; } = "Sequential";

    [MaxLength(10)]
    public Guid[] ApproverIds { get; init; } = [];

    [Required, MaxLength(100)]
    public SalesLineInput[] Lines { get; init; } = [];
}

public sealed class SalesActionRequest
{
    [MaxLength(100)]
    public GoodsReceiptInput[]? ReceiptLines { get; init; }
    public Guid RequestKey { get; init; }

    [Required]
    public string ExpectedVersion { get; init; } = "";

    [
        Required,
        RegularExpression(
            "^(Submit|Approve|Return|Unapprove|Publish|SendQuote|PlaceOrder|ConfirmOrder|ProposeShipmentDeadline|ProposeChange|Accept|Decline|RequestChange|Confirm|SubmitPayment|SubmitDocument|Cancel|Close|RejectShipmentCancellation|WithdrawShipmentCancellation|EscalateShipmentCancellation|Reopen|Hold|Release|Revise|Message|Finalize|AcknowledgeDelivery|ReturnPayment)$"
        )
    ]
    public string Action { get; init; } = "";

    [StringLength(3000)]
    public string Message { get; init; } = "";
    public Guid? HoldId { get; init; }
    public DateOnly? OccurredOn { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateOnly? ShipByOn { get; init; }
}

public sealed record GoodsReceiptInput(
    Guid LineId,
    decimal Quantity,
    decimal AcceptedQuantity,
    decimal RejectedQuantity
);

public sealed record SalesLineResponse(
    Guid Id,
    Guid? SourceLineId,
    Guid? ProductId,
    string Name,
    string Unit,
    string Specifications,
    string Lot,
    string Warehouse,
    decimal Quantity,
    decimal AcceptedQuantity,
    decimal RejectedQuantity,
    decimal UnitPrice,
    decimal DiscountRate,
    string TaxTreatment,
    decimal TaxRate,
    decimal Discount,
    decimal Net,
    decimal Tax,
    decimal Total,
    decimal Delivered,
    decimal Issued,
    decimal Received,
    decimal Accepted,
    decimal Invoiced,
    decimal Reserved
)
{
    public decimal OrderedQuantity { get; init; }
    public decimal ClosedQuantity { get; init; }
    public string TaxCode { get; init; } = "";
}

public sealed record SalesEventResponse(Guid ActorId, string Action, string Message, DateTimeOffset CreatedAt)
{
    /// <summary>Stable id of the event, used e.g. to translate a document chat message.</summary>
    public Guid Id { get; init; }
}

public sealed record SalesRevisionResponse(
    Guid Id,
    string Number,
    int Revision,
    string State,
    string Currency,
    decimal Amount,
    string Destination,
    DateTimeOffset? ValidUntil,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    IReadOnlyList<SalesEventResponse> Events
);

public sealed record SalesApprovalResponse(Guid UserId, int Position, int Round, bool Approved, bool Active);

public sealed record SalesHoldResponse(Guid Id, string Reason, bool Active);

public sealed record SalesFileResponse(Guid Id, string Name, bool Shared)
{
    public long Size { get; init; }
}

public sealed record SalesDocumentResponse(
    Guid Id,
    Guid OrganizationId,
    Guid BuyerId,
    Guid RfqId,
    Guid RootId,
    Guid? SourceId,
    string Kind,
    string Number,
    int Revision,
    string State,
    string Version,
    string BuyerName,
    string SellerName,
    string Market,
    string Currency,
    DateTimeOffset? ValidUntil,
    DateOnly? NeededOn,
    string Destination,
    string Incoterm,
    string IncotermPlace,
    string PaymentTerms,
    string Packaging,
    string Notes,
    string InternalNotes,
    string ExternalReference,
    string Issuer,
    decimal DocumentDiscount,
    decimal Fee,
    decimal FeeTaxRate,
    decimal Total,
    decimal PaidAmount,
    decimal Paid,
    string ApprovalMode,
    bool IsBuyer,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    IReadOnlyList<SalesLineResponse> Lines,
    IReadOnlyList<SalesEventResponse> Events,
    IReadOnlyList<SalesApprovalResponse> Approvals,
    IReadOnlyList<SalesHoldResponse> Holds,
    IReadOnlyList<SalesFileResponse> Files,
    IReadOnlyList<string> AllowedActions
)
{
    public DateOnly? EffectiveFrom { get; init; }
    public DateOnly? EffectiveUntil { get; init; }
    public string SellerAddress { get; init; } = "";
    public bool CanAddAttachments { get; init; }
    public string DeliveryMethod { get; init; } = "";
    public int RfqRevision { get; init; } = 1;
    public bool RfqChanged { get; init; }
    public bool BuyerPlacedOrder { get; init; }
    public string? DeliveryMode { get; init; }
    public int? DeliveryLeadDays { get; init; }
    public DateOnly? QuotedDeliveryOn { get; init; }
    public DateOnly? RequestedDeliveryOn { get; init; }
    public DateOnly? ProposedDeliveryOn { get; init; }
    public DateOnly? OfficialDeliveryOn { get; init; }
    public DateOnly? ExpectedDeliveryOn { get; init; }
    public DateOnly? ActualDeliveryOn { get; init; }
    public bool RequestedDeliveryBeforeLeadTime { get; init; }
    public bool LimitOrderQuantity { get; init; }
    public DeliveryDateChange[] DeliveryDateHistory { get; init; } = [];
    public bool SellerEditingProposal { get; init; }
    public Guid? RelatedReturnId { get; init; }

    // Bilateral trade completion; WorkflowStatus includes the subsequent commission settlement.
    public DateTimeOffset? CompletedAt { get; init; }
    public decimal CommissionOutstanding { get; init; }
    public decimal Credited { get; init; }
    public decimal Refunded { get; init; }
    public decimal Outstanding { get; init; }
    public decimal Unallocated { get; init; }
    public IReadOnlyList<SalesAllocationResponse> Allocations { get; init; } = [];
    public IReadOnlyList<SalesSourceResponse> Sources { get; init; } = [];
    public decimal? ExchangeRate { get; init; }
    public DateOnly? ExchangeRateDate { get; init; }
    public string ExchangeRateSource { get; init; } = "";
    public OrderMoneyResponse? Money { get; init; }
    public int? AvailableLateShipmentDiscountPercent { get; init; }
    public string? WorkflowStatus { get; init; }
    public OrderGuidanceResponse? Guidance { get; init; }
    public OrderOperationsResponse? Operations { get; init; }
    public ShipmentRecord? Shipment { get; init; }
    public DateOnly? ShipByOn { get; init; }
    public OrderChangeResponse? OrderChanges { get; init; }
    public string ReturnTreatment { get; init; } = "Refund";

    // Existing settlement documents are user declarations, including seller-confirmed receipts.
    public string? PaymentSource { get; init; }
    public PaymentScheduleTerms? PaymentScheduleTerms { get; init; }
    public PaymentScheduleResponse? PaymentSchedule { get; init; }
    public OrderPaymentPolicyResponse? PaymentPolicy { get; init; }
    public BuyerPaymentRestrictionResponse? BuyerPaymentRestriction { get; init; }
    public DateOnly? PaymentDate { get; init; }
    public DateOnly? GoodsReceivedOn { get; init; }
    public DateOnly? GoodsReceiptToday { get; init; }
    public IReadOnlyList<PaymentApplicationInput> PaymentApplications { get; init; } = [];
}

public interface ISalesService
{
    Task<MemberQuotationPage> MemberQuotationCandidatesAsync(
        Guid buyer,
        string? search,
        int page,
        CancellationToken ct
    );
    Task<IReadOnlyList<MemberQuotationComparison>> CompareMemberQuotationsAsync(
        Guid buyer,
        Guid[] ids,
        CancellationToken ct
    );
    Task<IReadOnlyList<MemberFollowUp>> ExpiringQuotationFollowUpsAsync(Guid seller, CancellationToken ct);
    Task<BuyerOrderActivityResponse> BuyerOrderActivityAsync(Guid actor, int months, CancellationToken ct);
    Task<BuyerOrderActivityResponse> SellerOrderActivityAsync(Guid actor, int months, CancellationToken ct);
    Task<SellerPerformanceResponse> SellerPerformanceAsync(Guid actor, int months, CancellationToken ct);
    Task<BuyerPerformanceResponse> BuyerPerformanceAsync(Guid actor, int months, CancellationToken ct);
    Task<IReadOnlyList<PaymentAttentionResponse>> PaymentAttentionAsync(
        Guid actor,
        string workspace,
        CancellationToken ct
    );
    Task<WorkAttentionResponse> WorkAttentionAsync(Guid actor, string workspace, CancellationToken ct);
    Task<SalesDocumentResponse> OrderChangeAsync(Guid actor, Guid id, OrderChangeCommand request, CancellationToken ct);
    Task<SalesDocumentResponse> PaymentScheduleAsync(
        Guid actor,
        Guid id,
        PaymentScheduleCommand request,
        CancellationToken ct
    );
    Task<SalesNumberResponse> ReserveQuotationNumberAsync(
        Guid actor,
        ReserveQuotationNumberRequest request,
        CancellationToken ct
    );
    Task<SalesNumberResponse> ReserveContractNumberAsync(
        Guid actor,
        ReserveContractNumberRequest request,
        CancellationToken ct
    );
    Task<SalesPage> ListAsync(
        Guid actor,
        string? kind,
        string? state,
        string? search,
        int page,
        CancellationToken ct,
        Guid? rfqId = null,
        DateTimeOffset? validUntilFrom = null,
        DateTimeOffset? validUntilBefore = null,
        bool effectiveOnly = false,
        SalesColumnFilters? columns = null,
        string? work = null
    );
    Task<SalesRegisterPage> RegisterAsync(
        Guid actor,
        string kind,
        string? state,
        string? search,
        int page,
        CancellationToken ct,
        DateTimeOffset? validUntilFrom,
        DateTimeOffset? validUntilBefore,
        SalesColumnFilters columns,
        string? work
    );
    Task<SalesDocumentResponse> GetAsync(Guid actor, Guid id, CancellationToken ct);
    Task<IReadOnlyList<SalesRevisionResponse>> HistoryAsync(Guid actor, Guid id, CancellationToken ct);
    Task<SalesDocumentResponse> SaveAsync(Guid actor, Guid? id, SaveSalesRequest request, CancellationToken ct);
    Task<SalesDocumentResponse> ActAsync(Guid actor, Guid id, SalesActionRequest request, CancellationToken ct);
    Task<SalesDocumentResponse> AllocateAsync(Guid actor, Guid id, AllocateSalesRequest request, CancellationToken ct);
    Task<SalesDocumentResponse> CaseAsync(Guid actor, Guid id, SalesCaseRequest request, CancellationToken ct);
    Task<SalesFlowResponse> FlowAsync(Guid actor, Guid id, CancellationToken ct);
    Task<IReadOnlyList<SalesSettlementOption>> SettlementOptionsAsync(
        Guid actor,
        Guid sourceId,
        string target,
        CancellationToken ct
    );
    Task<IReadOnlyList<SalesSourceLineOption>> SourceLinesAsync(
        Guid actor,
        Guid sourceId,
        string target,
        CancellationToken ct
    );
    Task<IReadOnlyList<SalesDocumentResponse>> CompatibleQuotesAsync(Guid actor, Guid sourceId, CancellationToken ct);
    Task<IReadOnlyList<SalesTeamResponse>> TeamAsync(Guid actor, CancellationToken ct);
    Task<IReadOnlyList<SalesTeamResponse>> InviteAsync(Guid actor, SalesTeamRequest request, CancellationToken ct);
    Task<IReadOnlyList<SalesTeamResponse>> JoinAsync(Guid actor, Guid organization, CancellationToken ct);
    Task<IReadOnlyList<SalesTeamResponse>> RevokeAsync(Guid actor, Guid user, CancellationToken ct);
    Task<SalesFileResponse> UploadAsync(
        Guid actor,
        Guid id,
        string name,
        string type,
        bool shared,
        byte[] bytes,
        CancellationToken ct,
        Guid? requestKey = null
    );
    Task<SalesDocumentResponse> DeleteFileAsync(Guid actor, Guid id, Guid file, CancellationToken ct);
    Task<(string Name, string Type, byte[] Content)> FileAsync(Guid actor, Guid id, Guid file, CancellationToken ct);
}
