namespace VYGO.Api.Features.Trade.Contracts;

public sealed record OrderTaskResponse(
    string Code,
    string ResponsibleParty,
    string? Action,
    Guid DocumentId,
    string DocumentNumber,
    bool CanAct,
    decimal? Amount = null,
    string? Item = null,
    decimal? Quantity = null,
    string? Unit = null,
    string? Detail = null
);

public sealed record OrderGuidanceResponse(
    string Stage,
    IReadOnlyList<OrderTaskResponse> Tasks,
    IReadOnlyList<OrderTaskResponse> CompletionBlockers
);

public sealed record OrderOperationsResponse(
    string Fulfillment,
    string Payment,
    bool CanShip,
    decimal BeforeDeliveryOutstanding,
    decimal Due,
    decimal Overdue,
    decimal Pending,
    DateOnly? NextDueOn
)
{
    public OrderDeliveryTimingResponse? DeliveryTiming { get; init; }
    public ShipmentCancellationResponse? ShipmentCancellation { get; init; }
    public ShipmentCancellationSupportResponse? ShipmentCancellationSupport { get; init; }
    public string? ShipmentDeadlineStatus => DeliveryTiming?.ShipmentDeadlineStatus;
    public bool ReceiptOverdue => DeliveryTiming?.ReceiptOverdue == true;
}

public sealed record ShipmentCancellationResponse(
    string Reason,
    DateTimeOffset RequestedAt,
    DateTimeOffset RespondBy,
    bool ResponseOverdue
);

public sealed record ShipmentCancellationSupportResponse(
    Guid Id,
    string Reason,
    DateTimeOffset RequestedAt,
    bool AwaitingResponse,
    string? Response,
    DateTimeOffset? RespondedAt
)
{
    public DateTimeOffset? SellerRespondBy { get; init; }
    public string? Outcome { get; init; }
}

public sealed record ShipmentRecord(DateOnly ShippedOn, DateOnly? AgreedShipByOn)
{
    public bool IsLate => ShippedOn > AgreedShipByOn;
}

public sealed record DeliveryDateChange(
    DateOnly? PreviousOn,
    DateOnly OfficialOn,
    DateTimeOffset AgreedAt,
    bool AgreedByBuyer,
    DateOnly? ExpectedOn
);

public sealed record OrderDeliveryTimingResponse(
    DateOnly? ShipByOn,
    DateOnly? ReceiveByOn,
    DateOnly Today,
    string? ShipmentDeadlineStatus,
    bool ReceiptOverdue
)
{
    public string? DeliveryDateRole { get; init; }
    public DateTimeOffset? ShipmentCancellationRespondBy { get; init; }
    public bool ShipmentCancellationResponseOverdue { get; init; }
}

public sealed record OrderMoneyResponse(
    decimal Expected,
    decimal DeclaredPending,
    decimal Received,
    decimal Refunded,
    decimal NetReceived,
    decimal Outstanding,
    decimal Overpaid,
    decimal InvoiceApplied
)
{
    public decimal LateShipmentDiscount { get; init; }
}
