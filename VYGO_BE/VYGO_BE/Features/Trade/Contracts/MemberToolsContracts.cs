namespace VYGO.Api.Features.Trade.Contracts;

public sealed record MemberQuotationCandidate(
    Guid Id,
    string Number,
    string SellerName,
    string State,
    string Currency,
    decimal Total,
    string? RequestSubject
);

public sealed record MemberQuotationPage(
    IReadOnlyList<MemberQuotationCandidate> Items,
    int TotalPages
);

public sealed record MemberQuotationSelection(Guid[] Ids);

public sealed record MemberQuotationLine(
    Guid Id, string Name, string Unit, string Specifications, decimal Quantity, decimal UnitPrice
);

public sealed record MemberQuotationTerms(
    Guid Id,
    string Number,
    string SellerName,
    string State,
    string Currency,
    decimal Total,
    DateTimeOffset? ValidUntil,
    string? DeliveryMode,
    int? DeliveryLeadDays,
    DateOnly? QuotedDeliveryOn,
    string Incoterm,
    string IncotermPlace,
    string Destination,
    string PaymentTerms,
    PaymentScheduleTerms? PaymentScheduleTerms,
    IReadOnlyList<MemberQuotationLine> Lines
);

public sealed record MemberQuotationComparison(MemberQuotationTerms Quotation, Guid? PublicSupplierId);

public sealed record MemberFollowUp(
    Guid Id,
    string Number,
    string BuyerName,
    string Subject,
    DateTimeOffset? DueAt
);

public sealed record MemberSellerFollowUps(
    IReadOnlyList<MemberFollowUp> Requests,
    IReadOnlyList<MemberFollowUp> Quotations
);
