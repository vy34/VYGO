using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Banking.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Banking.Services;

public sealed class BankWebhookService(VygoDbContext db, IConfiguration config)
{
    public bool Authenticate(string header, bool bankEvent)
    {
        if (!config.GetValue<bool>("BankHub:Enabled"))
            return false;
        var key = config[bankEvent ? "BankHub:EventSecretKey" : "BankHub:IpnApiKey"];
        if (string.IsNullOrWhiteSpace(key) || BankHubConfiguration.IsMasked(key))
            return false;
        // Bank events use X-Secret-Key; balance IPN uses Authorization: Apikey ... .
        if (!bankEvent)
        {
            if (!header.StartsWith("Apikey ", StringComparison.OrdinalIgnoreCase))
                return false;
            header = header[7..];
        }
        return CryptographicOperations.FixedTimeEquals(
            SHA256.HashData(Encoding.UTF8.GetBytes(key)),
            SHA256.HashData(Encoding.UTF8.GetBytes(header))
        );
    }

    public async Task EnqueueAsync(JsonElement payload, bool bankEvent, CancellationToken ct)
    {
        string key;
        if (!bankEvent)
            key = "ipn:" + BankHubPayload.Parse(payload).Id;
        else
        {
            var xid = BankHubPayload.Text(payload, "xid");
            var name = BankHubPayload.Text(payload, "event");
            if (
                xid.Length is 0 or > 100
                || name.Length is 0 or > 100
                || !payload.TryGetProperty("metadata", out var metadata)
                || metadata.ValueKind != JsonValueKind.Object
            )
                throw new TradeException("BANK_PAYLOAD_INVALID", 400);
            key = "event:" + xid;
        }
        await StoreAsync(key, bankEvent ? "BankEvent" : "Ipn", payload.GetRawText(), ct);
    }

    public Task EnqueueSePayWebhookAsync(Guid sellerId, JsonElement payload, CancellationToken ct)
    {
        if (payload.ValueKind != JsonValueKind.Object)
            throw new TradeException("BANK_PAYLOAD_INVALID", 400);
        var id = BankHubPayload.Text(payload, "id");
        var direction = BankHubPayload.Text(payload, "transferType");
        if (id == "0" || direction == "out")
            return Task.CompletedTask;
        if (!long.TryParse(id, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var transactionId)
            || transactionId <= 0 || direction != "in"
            || BankHubPayload.Text(payload, "accountNumber").Length is 0 or > 19
            || BankHubPayload.Text(payload, "referenceCode").Length > 100
            || BankHubPayload.Text(payload, "content").Length > 10000
            || !SePayWebhookClient.TryAmount(payload, "transferAmount", out var amount) || amount <= 0)
            throw new TradeException("BANK_PAYLOAD_INVALID", 400);
        _ = BankHubPayload.Date(BankHubPayload.Text(payload, "transactionDate"));
        return StoreAsync(
            $"sepay-webhook:{sellerId:N}:{transactionId}", SePayWebhookSettings.InboxEvent,
            JsonSerializer.Serialize(new SePayWebhookDelivery(sellerId, payload)), ct
        );
    }

    private async Task StoreAsync(string key, string eventType, string payload, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"DECLARE @r int; EXEC @r = sp_getapplock @Resource={"VYGO:BankInbox:" + key}, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=2000; IF @r < 0 THROW 51001, 'Inbox busy', 1;",
            ct
        );
        if (!await db.Set<BankWebhookInbox>().AnyAsync(x => x.DedupKey == key, ct))
        {
            db.Add(
                new BankWebhookInbox
                {
                    DedupKey = key,
                    EventType = eventType,
                    Payload = payload,
                    ReceivedAt = DateTimeOffset.UtcNow,
                }
            );
            await db.SaveChangesAsync(ct);
        }
        await tx.CommitAsync(ct);
    }
}
