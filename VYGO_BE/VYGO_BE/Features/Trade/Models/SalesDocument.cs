namespace VYGO.Api.Features.Trade.Models;

// OrganizationId is the seller's account ID. Team grants never change counterparty identity.
public sealed class SalesDocument
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public Guid BuyerId { get; set; }
    public Guid SellerProfileId { get; set; }
    public Guid RfqId { get; set; }
    public int RfqRevision { get; set; } = 1;
    public Guid RootId { get; set; }
    public Guid? SourceId { get; set; }
    public Guid? RelatedReturnId { get; set; }
    public Guid? DirectQuotationRootId { get; set; }
    public string Kind { get; set; } = "Quotation";
    public string Number { get; set; } = "";
    public int Revision { get; set; } = 1;
    public string State { get; set; } = "Draft";
    public bool BuyerPlacedOrder { get; set; }
    public bool SellerEditingProposal { get; set; }
    public string ApprovalMode { get; set; } = "Sequential";
    public string BuyerName { get; set; } = "";
    public string SellerName { get; set; } = "";
    public string Market { get; set; } = "Domestic";
    public string Currency { get; set; } = "VND";
    public decimal? ExchangeRate { get; set; }
    public DateOnly? ExchangeRateDate { get; set; }
    public string ExchangeRateSource { get; set; } = "";
    public DateTimeOffset? ValidUntil { get; set; }
    public DateOnly? EffectiveFrom { get; set; }
    public DateOnly? EffectiveUntil { get; set; }
    public DateOnly? NeededOn { get; set; }
    public DateOnly? ShipByOn { get; set; }
    public string? DeliveryMode { get; set; }
    public int? DeliveryLeadDays { get; set; }
    public DateOnly? QuotedDeliveryOn { get; set; }
    public DateOnly? RequestedDeliveryOn { get; set; }
    public bool LimitOrderQuantity { get; set; }
    public string Destination { get; set; } = "";
    public string DeliveryMethod { get; set; } = "";
    public string Incoterm { get; set; } = "";
    public string IncotermPlace { get; set; } = "";
    public string PaymentTerms { get; set; } = "";
    public string PaymentScheduleJson { get; set; } = "";
    public string PaymentScheduleProposalJson { get; set; } = "";
    public int PaymentScheduleRevision { get; set; }
    public string PaymentApplicationsJson { get; set; } = "";
    public DateOnly? PaymentDate { get; set; }
    public DateOnly? GoodsReceivedOn { get; set; }
    public string Packaging { get; set; } = "";
    public string Notes { get; set; } = "";
    public string InternalNotes { get; set; } = "";
    public string ExternalReference { get; set; } = "";
    public string Issuer { get; set; } = "";
    public decimal DocumentDiscount { get; set; }
    public decimal Fee { get; set; }
    public decimal FeeTaxRate { get; set; }
    public decimal Total { get; set; }
    public decimal PaidAmount { get; set; }
    public DateTimeOffset? CompletedAt { get; set; }
    public string PublicationJson { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
    public List<SalesLine> Lines { get; set; } = [];
    public List<SalesEvent> Events { get; set; } = [];
    public List<SalesApproval> Approvals { get; set; } = [];
    public List<SalesHold> Holds { get; set; } = [];
}

public sealed class SalesNumberReservation
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ActorId { get; set; }
    public Guid Key { get; set; }
    public Guid OrganizationId { get; set; }
    public Guid RfqId { get; set; }
    public string Kind { get; set; } = "Quotation";
    public string Number { get; set; } = "";
    public Guid? DocumentId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class SalesLine
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DocumentId { get; set; }
    public Guid? SourceLineId { get; set; }
    public Guid? ProductId { get; set; }
    public string? PurchasedCategoryCode { get; set; }
    public int Position { get; set; }
    public string Name { get; set; } = "";
    public string Unit { get; set; } = "kg";
    public string Specifications { get; set; } = "";
    public string Lot { get; set; } = "";
    public string Warehouse { get; set; } = "";
    public decimal Quantity { get; set; }
    public decimal AcceptedQuantity { get; set; }
    public decimal RejectedQuantity { get; set; }
    public decimal UnitPrice { get; set; }
    public decimal DiscountRate { get; set; }
    public string TaxTreatment { get; set; } = "Rate";
    public string TaxCode { get; set; } = "";
    public decimal TaxRate { get; set; }
    public decimal Discount { get; set; }
    public decimal Net { get; set; }
    public decimal Tax { get; set; }
    public decimal Total { get; set; }
    public decimal ClosedQuantity { get; set; }
    public decimal CompletedAcceptedQuantity { get; set; }
}

public sealed class SalesApproval
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DocumentId { get; set; }
    public int Round { get; set; }
    public int Position { get; set; }
    public Guid UserId { get; set; }
    public bool Approved { get; set; }
    public bool Active { get; set; }
}

public sealed class SalesEvent
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DocumentId { get; set; }
    public Guid ActorId { get; set; }
    public string Action { get; set; } = "";
    public string Message { get; set; } = "";
    public bool Internal { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}

public sealed class SalesHold
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DocumentId { get; set; }
    public string Reason { get; set; } = "";
    public Guid CreatedBy { get; set; }
    public bool Active { get; set; } = true;
    public Guid? CaseId { get; set; }
}

// Allocations reserve invoice balances in draft and become paid only after cash confirmation.
public sealed class SalesPaymentAllocation
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid PaymentId { get; set; }
    public Guid InvoiceId { get; set; }
    public decimal Amount { get; set; }
}

public sealed class SalesSourceLink
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DocumentId { get; set; }
    public Guid SourceId { get; set; }
    public Guid? DirectQuotationRootId { get; set; }
    public bool Active { get; set; } = true;
}

public sealed class SalesCase
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrderId { get; set; }
    public Guid OpenedBy { get; set; }
    public bool ProposedByBuyer { get; set; }
    public string State { get; set; } = "Open";
    public string Reason { get; set; } = "";
    public string Resolution { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ResolvedAt { get; set; }
}

public sealed class SalesCommand
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ActorId { get; set; }
    public Guid Key { get; set; }
    public Guid DocumentId { get; set; }
    public string Fingerprint { get; set; } = "";
}

public sealed class SalesTeamMember
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid OrganizationId { get; set; }
    public Guid UserId { get; set; }
    public string Name { get; set; } = "";
    public string Role { get; set; } = "Operator";
    public bool Accepted { get; set; }
    public bool Active { get; set; } = true;
}

public sealed class SalesAttachment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid DocumentId { get; set; }
    public string Name { get; set; } = "";
    public string ContentType { get; set; } = "";
    public bool Shared { get; set; }
    public byte[] Content { get; set; } = [];
}
