using System.Text.Json;

namespace VYGO.Api.Features.Banking.Contracts;

public sealed record BankAccountResponse(
    Guid Id,
    string BankName,
    string MaskedAccount,
    string AccountHolder,
    string Status,
    bool IsDefault,
    DateTimeOffset VerifiedAt
);

public sealed record BankLinkResponse(string HostedLinkUrl, DateTimeOffset ExpiresAt);

public sealed record BankPaymentResponse(
    Guid Id,
    Guid OrderId,
    string InstallmentKey,
    string PaymentCode,
    decimal ExpectedAmount,
    decimal PaidAmount,
    decimal RemainingAmount,
    string Status,
    string BankName,
    string AccountNumber,
    string AccountHolder,
    string? QrImageUrl,
    DateTimeOffset ExpiresAt,
    string TransferMemo
);

public sealed record BankPaymentContext(
    bool Enabled,
    bool HasActiveAccount,
    IReadOnlyList<BankPaymentResponse> Requests
)
{
    public decimal? Outstanding { get; init; }
}

public interface IBankHubClient
{
    Task<string> EnsureCompanyAsync(Guid seller, CancellationToken ct);
    Task<BankLinkResponseData> LinkAsync(
        string company,
        string purpose,
        string? account,
        CancellationToken ct,
        bool platform = false
    );
    Task<IReadOnlyList<JsonElement>> AccountsAsync(string company, CancellationToken ct);
    Task<IReadOnlyList<JsonElement>> TransactionsAsync(
        string company,
        DateTimeOffset from,
        DateTimeOffset through,
        CancellationToken ct
    );
}

public sealed record BankLinkResponseData(string Xid, string HostedLinkUrl, DateTimeOffset ExpiresAt);

public sealed record BankCredit(
    string Id,
    string AccountXid,
    string AccountNumber,
    string Direction,
    decimal Amount,
    string Content,
    string? PaymentCode,
    DateTimeOffset OccurredAt
);
