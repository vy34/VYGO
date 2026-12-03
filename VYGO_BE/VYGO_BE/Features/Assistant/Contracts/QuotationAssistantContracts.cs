using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Assistant.Contracts;

/// <summary>One line the seller is quoting; defaults to the RFQ items when the request sends none.</summary>
public sealed class QuotationDraftLineRequest
{
    public Guid? ProductId { get; init; }

    [Required, StringLength(200, MinimumLength = 1)]
    public string Name { get; init; } = "";

    [Range(typeof(decimal), "0", "1000000000")]
    public decimal Quantity { get; init; }

    [Required, RegularExpression("^(kg|tons|containers|pieces|boxes)$")]
    public string Unit { get; init; } = "kg";

    [StringLength(1000)]
    public string Specifications { get; init; } = "";
}

public sealed class QuotationDraftRequest
{
    /// <summary>Language of the generated texts (customer note, rationale, warnings).</summary>
    [RegularExpression("^(vi|en)$")]
    public string Language { get; init; } = "vi";

    /// <summary>Quotation currency; defaults to the RFQ currency, then VND.</summary>
    [RegularExpression("^(|VND|USD|EUR)$")]
    public string Currency { get; init; } = "";

    [MaxLength(20)]
    public QuotationDraftLineRequest[] Lines { get; init; } = [];
}

/// <summary>Seller's own price history for one line, already converted to the line's unit and currency.</summary>
public sealed record PriceHistory(
    int Count,
    int Won,
    int Lost,
    decimal? Min,
    decimal? Max,
    decimal? Median,
    decimal? Last,
    DateTimeOffset? LastAt,
    decimal? MedianQuantity
);

/// <summary>
/// Price range computed from data, never by the language model. <c>Basis</c>: History, HistoryAndReference,
/// Reference or None. <c>Confidence</c>: High, Medium, Low or None.
/// </summary>
public sealed record PriceSuggestion(
    decimal? Low,
    decimal? High,
    decimal? Recommended,
    string Basis,
    string Confidence,
    decimal? ReferencePrice,
    PriceHistory History
);

public sealed record QuotationDraftLine(
    int Index,
    Guid? ProductId,
    string Name,
    decimal Quantity,
    string Unit,
    string Specifications,
    decimal? UnitPrice,
    PriceSuggestion Price,
    string Rationale
);

public sealed record QuotationDraftResponse(
    Guid RfqId,
    string Currency,
    bool AiGenerated,
    string Model,
    IReadOnlyList<QuotationDraftLine> Lines,
    string Notes,
    string PaymentTerms,
    string Packaging,
    int? DeliveryLeadDays,
    int ValidityDays,
    string InternalSummary,
    IReadOnlyList<string> Warnings
);

public interface IQuotationAssistantService
{
    bool AiEnabled { get; }

    Task<QuotationDraftResponse> DraftAsync(
        Guid actor,
        Guid rfqId,
        QuotationDraftRequest request,
        CancellationToken ct
    );
}
