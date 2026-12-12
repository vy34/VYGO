namespace VYGO.Api.Features.Trade.Models;

public sealed class SupplierConversation
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid SellerProfileId { get; set; }
    public Guid BuyerId { get; set; }
    public bool StartedFromBuyerRecommendation { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public long BuyerDeliveredThrough { get; set; }
    public long BuyerReadThrough { get; set; }
    public long SellerDeliveredThrough { get; set; }
    public long SellerReadThrough { get; set; }
}

public sealed class SupplierChatMessage
{
    public long Id { get; set; }
    public Guid ConversationId { get; set; }
    public Guid SenderId { get; set; }
    public Guid RequestKey { get; set; }
    public string Text { get; set; } = "";
    public bool IsAutomatic { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
}
