using FirebaseAdmin;
using FirebaseAdmin.Messaging;
using Google.Apis.Auth.OAuth2;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Trade.Services;

public sealed class MobileNoticePushWorker(
    IServiceScopeFactory scopes,
    IConfiguration configuration,
    TimeProvider clock,
    ILogger<MobileNoticePushWorker> logger
) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var projectId = configuration["PushNotifications:FirebaseProjectId"];
        if (string.IsNullOrWhiteSpace(projectId))
            return;
        var deliverFrom = configuration.GetValue<DateTimeOffset?>("PushNotifications:DeliverFrom");

        FirebaseApp? app = null;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        try
        {
            do
            {
                try
                {
                    app ??= FirebaseApp.Create(
                        new AppOptions
                        {
                            ProjectId = projectId,
                            Credential = await GoogleCredential.GetApplicationDefaultAsync(stoppingToken),
                        },
                        "vygo-mobile-notices"
                    );
                    using var scope = scopes.CreateScope();
                    var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
                    await SendPendingAsync(db, FirebaseMessaging.GetMessaging(app), deliverFrom, stoppingToken);
                }
                catch (Exception e) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning(e, "Mobile notification processing failed and will be retried");
                }
            } while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
        finally
        {
            app?.Delete();
        }
    }

    private sealed record Recipient
    {
        public required string Token { get; init; }
        public required Guid SessionId { get; init; }
        public required Guid UserId { get; init; }
        public required DateTimeOffset RegisteredAt { get; init; }
        public required string Locale { get; init; }
    }

    private static IQueryable<Recipient> Recipients(VygoDbContext db, DateTimeOffset now) =>
        from device in db.Set<OrderPushDevice>()
        join session in db.AuthSessions on device.SessionId equals session.Id
        join user in db.Users on session.UserId equals user.Id
        where session.RevokedAt == null
            && session.ExpiresAt > now
            && session.SecurityStamp == user.SecurityStamp
            && !user.BusinessSuspended
        select new Recipient
        {
            Token = device.Token,
            SessionId = device.SessionId,
            UserId = session.UserId,
            RegisteredAt = device.RegisteredAt,
            Locale = device.Locale,
        };

    public static IQueryable<MarketplaceNotice> PendingNotices(
        VygoDbContext db,
        DateTimeOffset now,
        DateTimeOffset? deliverFrom = null
    )
    {
        var recipients = Recipients(db, now);
        var cutoff = now.AddDays(-1);
        var pending = db.Set<MarketplaceNotice>()
            .Where(n => n.MobilePushCompletedAt == null
                && (n.MobilePushNextAttemptAt == null || n.MobilePushNextAttemptAt <= now)
                && n.CreatedAt > cutoff
                && n.CreatedAt <= now
                && recipients.Any(d => d.UserId == n.UserId && d.RegisteredAt <= n.CreatedAt));
        return deliverFrom is { } start ? pending.Where(n => n.CreatedAt >= start) : pending;
    }

    private async Task SendPendingAsync(
        VygoDbContext db,
        FirebaseMessaging messaging,
        DateTimeOffset? deliverFrom,
        CancellationToken ct
    )
    {
        var pending = PendingNotices(db, clock.GetUtcNow(), deliverFrom);
        var batch = await pending.AsNoTracking().OrderBy(x => x.CreatedAt).ThenBy(x => x.Id).Take(20).ToArrayAsync(ct);

        foreach (var notice in batch)
        {
            var nextAttempt = clock.GetUtcNow().AddMinutes(2);
            var claimed = await pending.Where(x => x.Id == notice.Id)
                .ExecuteUpdateAsync(set => set.SetProperty(x => x.MobilePushNextAttemptAt, nextAttempt), ct);
            if (claimed == 0)
                continue;

            using var attempt = CancellationTokenSource.CreateLinkedTokenSource(ct);
            attempt.CancelAfter(TimeSpan.FromSeconds(50));
            if (await SendAsync(db, messaging, notice, attempt.Token))
                await db.Set<MarketplaceNotice>().Where(x => x.Id == notice.Id)
                    .ExecuteUpdateAsync(set => set.SetProperty(x => x.MobilePushCompletedAt, clock.GetUtcNow()), ct);
        }
    }

    private async Task<bool> SendAsync(
        VygoDbContext db,
        FirebaseMessaging messaging,
        MarketplaceNotice notice,
        CancellationToken ct
    )
    {
        var devices = await Recipients(db, clock.GetUtcNow())
            .Where(d => d.UserId == notice.UserId && d.RegisteredAt <= notice.CreatedAt)
            .ToArrayAsync(ct);
        var completed = true;
        foreach (var language in devices.GroupBy(x => x.Locale))
        foreach (var chunk in language.Chunk(100))
        {
            var response = await messaging.SendEachForMulticastAsync(CreateMessage(notice, language.Key, chunk), ct);
            for (var index = 0; index < chunk.Length; index++)
            {
                var result = response.Responses[index];
                if (result.IsSuccess)
                    continue;

                if (result.Exception.MessagingErrorCode == MessagingErrorCode.Unregistered)
                {
                    var retired = chunk[index];
                    await db.Set<OrderPushDevice>()
                        .Where(x => x.Token == retired.Token && x.SessionId == retired.SessionId)
                        .ExecuteDeleteAsync(ct);
                }
                else
                {
                    completed = false;
                    logger.LogWarning("Mobile notification {NoticeId} failed with {Code}", notice.Id, result.Exception.MessagingErrorCode);
                }
            }
        }
        return completed;
    }

    private static MulticastMessage CreateMessage(MarketplaceNotice notice, string locale, Recipient[] devices)
    {
        var id = notice.Id.ToString();
        var eventName = notice.Title.Split(" · ", 2, StringSplitOptions.None)[0];
        var data = new Dictionary<string, string> { ["noticeId"] = id };
        if (eventName == "Order PlaceOrder" && notice.DocumentId is Guid orderId)
            data["orderId"] = orderId.ToString();

        return new MulticastMessage
        {
            // Android 25.x registers with FCM tokens.
#pragma warning disable CS0618
            Tokens = devices.Select(x => x.Token).ToArray(),
#pragma warning restore CS0618
            Notification = new Notification { Title = "VYGO", Body = Preview(notice, eventName, locale == "vi") },
            Data = data,
            Android = new AndroidConfig
            {
                Priority = Priority.High,
                TimeToLive = TimeSpan.FromHours(1),
                Notification = new AndroidNotification
                {
                    ChannelId = "orders",
                    Tag = id,
                    Visibility = NotificationVisibility.PRIVATE,
                },
            },
        };
    }

    private static string Preview(MarketplaceNotice notice, string eventName, bool vi)
    {
        if (notice.ConversationId.HasValue)
            return vi ? "Bạn có tin nhắn mới" : "You have a new message";
        var labels = eventName.Split(" / ", 2, StringSplitOptions.None);
        if (labels.Length == 2)
            return labels[vi ? 0 : 1];

        return eventName switch
        {
            "Order PlaceOrder" => vi ? "Bạn có đơn hàng mới" : "You have a new order",
            "Order ConfirmOrder" => vi ? "Đơn hàng đã được xác nhận" : "Order confirmed",
            "RFQ Submit" => vi ? "Bạn có yêu cầu báo giá mới" : "You have a new quotation request",
            "Quotation SendQuote" or "Quotation Publish" => vi ? "Bạn có báo giá mới" : "You have a new quotation",
            "L3Submitted" => vi ? "Có hồ sơ L3 chờ thẩm định" : "L3 application awaiting review",
            "L3Approved" => vi ? "Hồ sơ L3 đã được phê duyệt" : "L3 application approved",
            _ when notice.CalendarEventId.HasValue => vi ? "Bạn có lời nhắc lịch" : "You have a calendar reminder",
            _ when notice.SourcingRequestId.HasValue => vi ? "Nhu cầu mua hàng có cập nhật" : "Purchase request updated",
            _ when notice.RfqId.HasValue => vi ? "Yêu cầu báo giá có cập nhật" : "Quotation request updated",
            _ when notice.DocumentId.HasValue => vi ? "Giao dịch có cập nhật" : "Transaction updated",
            _ => vi ? "Bạn có thông báo mới" : "You have a new notification",
        };
    }
}
