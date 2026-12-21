namespace VYGO.Api.Features.Banking.Services;

public sealed class SePayWebhookSettings
{
    public const string Provider = "SePayWebhooks";
    public const string InboxEvent = "SePayWebhook";
    public const string AccountPrefix = "sepay-webhooks:";
    private readonly Dictionary<Guid, SePayWebhookSeller> sellers = [];

    public SePayWebhookSettings(IConfiguration configuration)
    {
        if (!configuration.GetValue<bool>("SePayWebhooks:Enabled"))
            return;

        var accounts = new HashSet<Guid>();
        var keys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var section in configuration.GetSection("SePayWebhooks:Sellers").GetChildren())
        {
            if (!Guid.TryParse(section.Key, out var sellerId) || sellerId == Guid.Empty)
                throw new InvalidOperationException("SePayWebhooks:Sellers must be keyed by VYGO Seller user ID.");
            if (!Guid.TryParse(section["BankAccountId"], out var accountId) || accountId == Guid.Empty)
                throw new InvalidOperationException($"Configure {section.Path}:BankAccountId with the SePay API v2 UUID.");
            var token = Credential(section, "ApiToken");
            var key = Credential(section, "WebhookApiKey");
            if (!accounts.Add(accountId) || !keys.Add(key) || !sellers.TryAdd(sellerId, new(accountId, token, key)))
                throw new InvalidOperationException("Use a distinct SePay account and webhook API key for each Seller.");
        }
        if (sellers.Count == 0)
            throw new InvalidOperationException("Configure at least one Seller before enabling SePayWebhooks.");
    }

    public bool Enabled => sellers.Count > 0;
    public Guid[] SellerIds => sellers.Keys.ToArray();
    internal SePayWebhookSeller? ForSeller(Guid id) => sellers.GetValueOrDefault(id);
    public string? AccountXid(Guid id) => ForSeller(id)?.AccountXid;

    private static string Credential(IConfigurationSection section, string name)
    {
        var value = section[name];
        if (string.IsNullOrWhiteSpace(value) || value.Any(char.IsWhiteSpace) || BankHubConfiguration.IsMasked(value))
            throw new InvalidOperationException($"Configure {section.Path}:{name} with its original value.");
        return value;
    }
}

internal sealed record SePayWebhookSeller(Guid AccountId, string ApiToken, string WebhookApiKey)
{
    public string AccountXid => SePayWebhookSettings.AccountPrefix + AccountId.ToString("D");
    public override string ToString() => AccountXid;
}
