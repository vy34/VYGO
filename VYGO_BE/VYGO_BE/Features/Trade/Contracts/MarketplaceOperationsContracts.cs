using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed record MarketplaceSettingsResponse(Guid OrganizationId, bool RequireApproval);

public sealed record MarketplaceSettingsRequest(bool RequireApproval);

public sealed record MarketplaceNoticeResponse(
    Guid Id,
    Guid? DocumentId,
    string Title,
    DateTimeOffset CreatedAt,
    DateTimeOffset? ReadAt
)
{
    public Guid? ConversationId { get; init; }
    public Guid? RfqId { get; init; }
    public Guid? SourcingRequestId { get; init; }
    public Guid? CalendarEventId { get; init; }
    public DateOnly? CalendarOn { get; init; }
    public DateTimeOffset? CalendarStartsAt { get; init; }
    public bool IsBuyer { get; init; }
}

public sealed record MarketplaceSellerResponse(Guid Id, string Name);

public sealed class FeeStatementRequest
{
    public Guid RequestKey { get; init; }
    public Guid SellerId { get; init; }

    [RegularExpression("^(VND|USD|EUR)$")]
    public string Currency { get; init; } = "VND";
    public DateOnly PeriodFrom { get; init; }
    public DateOnly PeriodTo { get; init; }
    public DateOnly DueOn { get; init; }
}

public sealed record FeeStatementLine(
    Guid OrderId,
    string Number,
    decimal OpeningCharge,
    decimal PeriodCharge,
    decimal TotalCharge,
    decimal PaidToDate,
    decimal Due,
    decimal Credit
);

public sealed record FeeStatementResponse(
    Guid Id,
    Guid SellerId,
    string Currency,
    DateOnly PeriodFrom,
    DateOnly PeriodTo,
    DateOnly DueOn,
    DateTimeOffset CreatedAt,
    DateTimeOffset? RemindedAt,
    IReadOnlyList<FeeStatementLine> Lines,
    decimal OutstandingSnapshot,
    decimal OutstandingNow
);

public interface IMarketplaceOperations
{
    Task<IReadOnlyList<CustomerDebtResponse>> CustomerDebtsAsync(Guid actor, CancellationToken ct);
    Task<IReadOnlyList<MarketplaceSellerResponse>> SellersAsync(Guid admin, string? search, CancellationToken ct);
    Task<MarketplaceSettingsResponse> SettingsAsync(
        Guid actor,
        Guid organization,
        bool? requireApproval,
        CancellationToken ct
    );
    Task<IReadOnlyList<MarketplaceNoticeResponse>> NoticesAsync(Guid actor, Guid? markRead, CancellationToken ct);
    Task<IReadOnlyList<MarketplaceNoticeResponse>> ReadAllNoticesAsync(Guid actor, CancellationToken ct);
    Task<IReadOnlyList<MarketplaceNoticeResponse>> DeleteNoticeAsync(Guid actor, Guid id, CancellationToken ct);
    Task<IReadOnlyList<FeeStatementResponse>> StatementsAsync(Guid actor, Guid seller, CancellationToken ct);
    Task<FeeStatementResponse> CreateStatementAsync(Guid admin, FeeStatementRequest request, CancellationToken ct);
    Task<FeeStatementResponse> RemindStatementAsync(Guid admin, Guid statement, CancellationToken ct);
}
