using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Services;

public sealed class SupplierChatService(
    VygoDbContext db,
    ISupplierChatRealtime realtime,
    PurchaseRecommendations recommendations
) : ISupplierChatService
{
    private static void Need(bool condition, string code, int status = 400)
    {
        if (!condition)
            throw new TradeException(code, status);
    }

    private IQueryable<Guid> Organizations(Guid actor) =>
        db.Set<SalesTeamMember>().Where(x => x.UserId == actor && x.Active && x.Accepted).Select(x => x.OrganizationId);

    private IQueryable<SupplierConversation> BuyerInitiated() =>
        db.Set<SupplierConversation>()
            .Where(conversation =>
                db.Set<SupplierChatMessage>()
                    .Any(message =>
                        message.ConversationId == conversation.Id && message.SenderId == conversation.BuyerId
                    )
                || db.Rfqs.Any(rfq =>
                    rfq.BuyerId == conversation.BuyerId
                    && rfq.SellerProfileId == conversation.SellerProfileId
                    && (rfq.SubmittedAt != null || rfq.Status != "Draft" && rfq.Status != "Cancelled")
                )
            );

    private IQueryable<SupplierConversation> Visible(Guid actor)
    {
        var organizations = Organizations(actor);
        return from conversation in db.Set<SupplierConversation>()
            join seller in db.SellerProfiles on conversation.SellerProfileId equals seller.Id
            where
                conversation.BuyerId == actor
                    && (
                        !conversation.StartedFromBuyerRecommendation
                        || db.Set<SupplierChatMessage>().Any(m => m.ConversationId == conversation.Id)
                        || BuyerInitiated().Any(x => x.Id == conversation.Id)
                    )
                || (seller.OwnerUserId == actor || organizations.Contains(seller.OwnerUserId))
                    && (
                        conversation.StartedFromBuyerRecommendation
                        || BuyerInitiated().Any(x => x.Id == conversation.Id)
                    )
            select conversation;
    }

    /// <summary>A seller may keep writing to a suggested buyer unless that buyer's business is suspended.</summary>
    private static bool CanContact(Guid actor, SupplierConversation conversation, ApplicationUser buyer) =>
        actor == buyer.Id || !conversation.StartedFromBuyerRecommendation || !buyer.BusinessSuspended;

    private async Task<SupplierConversation> Owned(Guid actor, Guid id, CancellationToken ct) =>
        await Visible(actor).SingleOrDefaultAsync(x => x.Id == id, ct)
        ?? throw new TradeException("CONVERSATION_NOT_FOUND", 404);

    private Task<int> Lock(CancellationToken ct) =>
        db.Database.ExecuteSqlRawAsync(
            "DECLARE @r int; EXEC @r = sp_getapplock @Resource=N'VYGO:SupplierChat', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @r < 0 THROW 51001, 'Chat busy', 1;",
            ct
        );

    public async Task<SupplierConversationResponse> StartAsync(Guid buyer, Guid sellerId, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var seller = await db.SellerProfiles.SingleOrDefaultAsync(
            x => x.Id == sellerId && x.Status == SellerProfileStatus.Published,
            ct
        );
        Need(seller is not null, "SUPPLIER_NOT_FOUND", 404);
        Need(
            seller!.OwnerUserId != buyer && !await Organizations(buyer).ContainsAsync(seller.OwnerUserId, ct),
            "CHAT_SELF_NOT_ALLOWED"
        );
        var conversation = await db.Set<SupplierConversation>()
            .SingleOrDefaultAsync(x => x.BuyerId == buyer && x.SellerProfileId == sellerId, ct);
        if (conversation is null)
        {
            conversation = new()
            {
                BuyerId = buyer,
                SellerProfileId = sellerId,
                UpdatedAt = DateTimeOffset.UtcNow,
            };
            db.Add(conversation);
            await db.SaveChangesAsync(ct);
        }
        // Only an empty conversation gets a greeting, including threads opened before this feature.
        // The transaction lock makes simultaneous opens/retries create exactly one greeting.
        var greeted = !await db.Set<SupplierChatMessage>().AnyAsync(x => x.ConversationId == conversation.Id, ct);
        if (greeted)
        {
            var greeting = new SupplierChatMessage
            {
                ConversationId = conversation.Id,
                SenderId = seller.OwnerUserId,
                RequestKey = Guid.NewGuid(),
                IsAutomatic = true,
                CreatedAt = DateTimeOffset.UtcNow,
                Text = $"Chào bạn! {seller.DisplayName} rất vui được hỗ trợ. Bạn cần tư vấn sản phẩm hay báo giá?",
            };
            db.Add(greeting);
            conversation.UpdatedAt = greeting.CreatedAt;
            await db.SaveChangesAsync(ct);
        }
        await transaction.CommitAsync(ct);
        if (greeted)
            await realtime.ChangedAsync([buyer], conversation.Id);
        return await GetAsync(buyer, conversation.Id, null, ct);
    }

    public async Task<SupplierConversationPage> ListAsync(
        Guid actor,
        int page,
        CancellationToken ct,
        string? search = null
    )
    {
        page = Math.Max(1, page);
        var conversations = Visible(actor);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            Need(term.Length <= 200, "FILTER_INVALID");
            conversations =
                from conversation in conversations
                join seller in db.SellerProfiles on conversation.SellerProfileId equals seller.Id
                join buyer in db.Users on conversation.BuyerId equals buyer.Id
                where
                    conversation.BuyerId == actor
                        ? seller.DisplayName.Contains(term)
                        : (buyer.CompanyName ?? buyer.DisplayName).Contains(term)
                select conversation;
        }
        var count = await conversations.CountAsync(ct);
        var items = await (
            from conversation in conversations
            join seller in db.SellerProfiles on conversation.SellerProfileId equals seller.Id
            join buyer in db.Users on conversation.BuyerId equals buyer.Id
            orderby conversation.UpdatedAt descending, conversation.Id
            select new SupplierConversationRow(
                conversation.Id,
                seller.Id,
                conversation.BuyerId == actor ? seller.DisplayName : buyer.CompanyName ?? buyer.DisplayName,
                db.Set<SupplierChatMessage>()
                    .Where(x => x.ConversationId == conversation.Id)
                    .OrderByDescending(x => x.Id)
                    .Select(x => x.Text)
                    .FirstOrDefault()
                ?? "",
                conversation.UpdatedAt
            )
        )
            .Skip((page - 1) * 20)
            .Take(20)
            .ToArrayAsync(ct);
        return new(items, page, count);
    }

    public async Task<SupplierConversationResponse> StartFromBuyerRecommendationAsync(
        Guid seller,
        Guid buyer,
        CancellationToken ct
    )
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        Need(await recommendations.CanStartAsync(seller, buyer, ct), "BUYER_RECOMMENDATION_UNAVAILABLE", 404);
        var profile = await db
            .SellerProfiles.Where(x => x.OwnerUserId == seller && x.Status == SellerProfileStatus.Published)
            .Select(x => (Guid?)x.Id)
            .SingleOrDefaultAsync(ct);
        var sellerId = profile ?? throw new TradeException("SUPPLIER_UNAVAILABLE", 409);
        var conversation = await db.Set<SupplierConversation>()
            .SingleOrDefaultAsync(x => x.BuyerId == buyer && x.SellerProfileId == sellerId, ct);
        if (conversation is null)
        {
            conversation = new()
            {
                BuyerId = buyer,
                SellerProfileId = sellerId,
                UpdatedAt = DateTimeOffset.UtcNow,
            };
            db.Add(conversation);
        }
        if (!await BuyerInitiated().AnyAsync(x => x.Id == conversation.Id, ct))
            conversation.StartedFromBuyerRecommendation = true;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return await GetAsync(seller, conversation.Id, null, ct);
    }

    public async Task<SupplierConversationResponse> StartFromRfqAsync(Guid actor, Guid rfqId, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var organizations = Organizations(actor);
        var rfq = await db
            .Rfqs.Include(x => x.Seller)
            .SingleOrDefaultAsync(
                x =>
                    x.Id == rfqId
                    && (x.Seller.OwnerUserId == actor || organizations.Contains(x.Seller.OwnerUserId))
                    && (x.SubmittedAt != null || x.Status != "Draft" && x.Status != "Cancelled"),
                ct
            );
        Need(rfq is not null, "RFQ_NOT_FOUND", 404);
        Need(rfq!.Seller.Status == SellerProfileStatus.Published, "SUPPLIER_UNAVAILABLE", 409);
        var conversation = await db.Set<SupplierConversation>()
            .SingleOrDefaultAsync(x => x.BuyerId == rfq.BuyerId && x.SellerProfileId == rfq.SellerProfileId, ct);
        if (conversation is null)
        {
            conversation = new()
            {
                BuyerId = rfq.BuyerId,
                SellerProfileId = rfq.SellerProfileId,
                UpdatedAt = DateTimeOffset.UtcNow,
            };
            db.Add(conversation);
            await db.SaveChangesAsync(ct);
        }
        await transaction.CommitAsync(ct);
        return await GetAsync(actor, conversation.Id, null, ct);
    }

    public async Task<SupplierConversationResponse> GetAsync(Guid actor, Guid id, long? before, CancellationToken ct)
    {
        var conversation = await Owned(actor, id, ct);
        var seller = await db.SellerProfiles.SingleAsync(x => x.Id == conversation.SellerProfileId, ct);
        var buyer = await db.Users.SingleAsync(x => x.Id == conversation.BuyerId, ct);
        var messages = await (
            from message in db.Set<SupplierChatMessage>()
            join sender in db.Users on message.SenderId equals sender.Id
            where message.ConversationId == id && (before == null || message.Id < before)
            orderby message.Id descending
            select new SupplierChatMessageResponse(
                message.Id,
                sender.Id,
                message.IsAutomatic ? seller.DisplayName : sender.DisplayName,
                message.SenderId == conversation.BuyerId,
                message.Text,
                message.CreatedAt
            )
            {
                IsAutomatic = message.IsAutomatic,
            }
        )
            .Take(51)
            .ToArrayAsync(ct);
        return new(
            id,
            seller.Id,
            buyer.Id,
            seller.DisplayName,
            buyer.CompanyName ?? buyer.DisplayName,
            buyer.Id == actor,
            seller.Status == SellerProfileStatus.Published && CanContact(actor, conversation, buyer),
            messages.Take(50).Reverse().ToArray(),
            messages.Length > 50
        )
        {
            PartnerReceipt =
                buyer.Id == actor
                    ? new(conversation.SellerDeliveredThrough, conversation.SellerReadThrough)
                    : new(conversation.BuyerDeliveredThrough, conversation.BuyerReadThrough),
            OwnReceipt =
                buyer.Id == actor
                    ? new(conversation.BuyerDeliveredThrough, conversation.BuyerReadThrough)
                    : new(conversation.SellerDeliveredThrough, conversation.SellerReadThrough),
        };
    }

    public async Task<SupplierChatAccess> AccessAsync(Guid actor, Guid id, CancellationToken ct)
    {
        var conversation = await Owned(actor, id, ct);
        if (conversation.BuyerId != actor)
            return new(id, false, [conversation.BuyerId]);
        var owner = await db
            .SellerProfiles.Where(x => x.Id == conversation.SellerProfileId)
            .Select(x => x.OwnerUserId)
            .SingleAsync(ct);
        var staff = await db.Set<SalesTeamMember>()
            .Where(x => x.OrganizationId == owner && x.Active && x.Accepted)
            .Select(x => x.UserId)
            .ToArrayAsync(ct);
        return new(id, true, staff.Append(owner).Distinct().ToArray());
    }

    public async Task<SupplierChatReceipt> AcknowledgeAsync(
        Guid actor,
        Guid id,
        SupplierChatReceiptRequest request,
        CancellationToken ct
    )
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var conversation = await Owned(actor, id, ct);
        var buyer = actor == conversation.BuyerId;
        Need(
            await db.Set<SupplierChatMessage>()
                .AnyAsync(
                    x =>
                        x.Id == request.MessageId
                        && x.ConversationId == id
                        && !x.IsAutomatic
                        && (buyer ? x.SenderId != conversation.BuyerId : x.SenderId == conversation.BuyerId),
                    ct
                ),
            "MESSAGE_INVALID"
        );
        var delivered = buyer ? conversation.BuyerDeliveredThrough : conversation.SellerDeliveredThrough;
        var read = buyer ? conversation.BuyerReadThrough : conversation.SellerReadThrough;
        var next = new SupplierChatReceipt(
            Math.Max(delivered, request.MessageId),
            request.Read ? Math.Max(read, request.MessageId) : read
        );
        if (next.DeliveredThrough == delivered && next.ReadThrough == read)
            return next;
        if (buyer)
        {
            conversation.BuyerDeliveredThrough = next.DeliveredThrough;
            conversation.BuyerReadThrough = next.ReadThrough;
        }
        else
        {
            conversation.SellerDeliveredThrough = next.DeliveredThrough;
            conversation.SellerReadThrough = next.ReadThrough;
        }
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        var access = await AccessAsync(actor, id, ct);
        await realtime.ChangedAsync(access.PartnerIds.Append(actor).ToArray(), id);
        return next;
    }

    public async Task<SupplierChatMessageResponse> SendAsync(
        Guid actor,
        Guid id,
        SupplierChatSendRequest request,
        CancellationToken ct
    )
    {
        var text = request.Text?.Trim() ?? "";
        Need(text.Length is > 0 and <= 3000 && request.RequestKey != Guid.Empty, "MESSAGE_INVALID");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var conversation = await Owned(actor, id, ct);
        var sender = await db.Users.SingleAsync(x => x.Id == actor, ct);
        var previous = await db.Set<SupplierChatMessage>()
            .SingleOrDefaultAsync(x => x.SenderId == actor && x.RequestKey == request.RequestKey, ct);
        if (previous is not null)
        {
            Need(previous.ConversationId == id && previous.Text == text, "REQUEST_KEY_REUSED", 409);
            return new(
                previous.Id,
                actor,
                sender.DisplayName,
                actor == conversation.BuyerId,
                previous.Text,
                previous.CreatedAt
            );
        }
        var seller = await db.SellerProfiles.SingleAsync(x => x.Id == conversation.SellerProfileId, ct);
        Need(seller.Status == SellerProfileStatus.Published, "SUPPLIER_UNAVAILABLE", 409);
        if (conversation.StartedFromBuyerRecommendation && actor != conversation.BuyerId)
        {
            var buyer = await db.Users.SingleAsync(x => x.Id == conversation.BuyerId, ct);
            Need(CanContact(actor, conversation, buyer), "BUYER_RECOMMENDATION_UNAVAILABLE", 409);
        }
        var message = new SupplierChatMessage
        {
            ConversationId = id,
            SenderId = actor,
            RequestKey = request.RequestKey,
            Text = text,
            CreatedAt = DateTimeOffset.UtcNow,
        };
        db.Add(message);
        conversation.UpdatedAt = message.CreatedAt;
        var recipients =
            actor == conversation.BuyerId
                ? (
                    await db.Set<SalesTeamMember>()
                        .Where(x => x.OrganizationId == seller.OwnerUserId && x.Active && x.Accepted)
                        .Select(x => x.UserId)
                        .ToArrayAsync(ct)
                )
                    .Append(seller.OwnerUserId)
                    .Distinct()
                : [conversation.BuyerId];
        var title = "Có tin nhắn mới / New message · " + sender.DisplayName;
        foreach (var recipient in recipients.Where(x => x != actor))
            db.Add(
                new MarketplaceNotice
                {
                    UserId = recipient,
                    ConversationId = id,
                    Title = title[..Math.Min(200, title.Length)],
                    CreatedAt = message.CreatedAt,
                }
            );
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        await realtime.ChangedAsync(recipients.Append(actor).Distinct().ToArray(), id);
        return new(message.Id, actor, sender.DisplayName, actor == conversation.BuyerId, text, message.CreatedAt);
    }
}
