using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Trade.Contracts;

public sealed record StartSupplierChatRequest(Guid SellerId);

public sealed class SupplierChatSendRequest
{
    public Guid RequestKey { get; init; }

    [Required, StringLength(3000)]
    public string Text { get; init; } = "";
}

public sealed record SupplierChatMessageResponse(
    long Id,
    Guid SenderId,
    string SenderName,
    bool IsBuyer,
    string Text,
    DateTimeOffset CreatedAt
)
{
    public bool IsAutomatic { get; init; }
}

public sealed record SupplierChatReceipt(long DeliveredThrough, long ReadThrough);

public sealed record SupplierChatReceiptRequest(long MessageId, bool Read = false);

public sealed record SupplierChatAccess(Guid ConversationId, bool IsBuyer, IReadOnlyList<Guid> PartnerIds);

public sealed record SupplierConversationResponse(
    Guid Id,
    Guid SellerId,
    Guid BuyerId,
    string SellerName,
    string BuyerName,
    bool IsBuyer,
    bool CanSend,
    IReadOnlyList<SupplierChatMessageResponse> Messages,
    bool HasMore
)
{
    public SupplierChatReceipt PartnerReceipt { get; init; } = new(0, 0);
    public SupplierChatReceipt OwnReceipt { get; init; } = new(0, 0);
}

public sealed record SupplierConversationRow(
    Guid Id,
    Guid SellerId,
    string PartnerName,
    string LastMessage,
    DateTimeOffset UpdatedAt
);

public sealed record SupplierConversationPage(IReadOnlyList<SupplierConversationRow> Items, int Page, int TotalCount);

public interface ISupplierChatService
{
    Task<SupplierConversationResponse> StartAsync(Guid buyer, Guid seller, CancellationToken ct);
    Task<SupplierConversationResponse> StartFromBuyerRecommendationAsync(Guid seller, Guid buyer, CancellationToken ct);
    Task<SupplierConversationResponse> StartFromRfqAsync(Guid actor, Guid rfqId, CancellationToken ct);
    Task<SupplierConversationPage> ListAsync(Guid actor, int page, CancellationToken ct, string? search = null);
    Task<SupplierConversationResponse> GetAsync(Guid actor, Guid id, long? before, CancellationToken ct);
    Task<SupplierChatMessageResponse> SendAsync(
        Guid actor,
        Guid id,
        SupplierChatSendRequest request,
        CancellationToken ct
    );
    Task<SupplierChatAccess> AccessAsync(Guid actor, Guid id, CancellationToken ct);
    Task<SupplierChatReceipt> AcknowledgeAsync(
        Guid actor,
        Guid id,
        SupplierChatReceiptRequest request,
        CancellationToken ct
    );
}

public interface ISupplierChatRealtime
{
    Task ChangedAsync(IReadOnlyList<Guid> recipients, Guid conversationId);
}
