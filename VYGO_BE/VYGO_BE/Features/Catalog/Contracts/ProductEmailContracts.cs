using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Catalog.Contracts;

public sealed record ProductEmailSettings(bool Enabled, string Locale, string[] Categories)
{
    public int SendHourVietnam { get; init; } = 9;
    public string? Recipient { get; init; }
    public string? PendingRecipient { get; init; }
    public DateTimeOffset? VerificationExpiresAt { get; init; }
}

public sealed record SaveProductEmailSettings(bool Enabled, string Locale);

public sealed record ProductEmailHistory(
    Guid Id,
    DateOnly Day,
    string State,
    int Attempts,
    DateTimeOffset? SentAt,
    string? ErrorCode,
    int ProductCount
);

public sealed class ProductEmailRecipientException(string code, int status = 400) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}

public sealed class ChangeProductEmailRecipient
{
    [Required, EmailAddress, StringLength(254)]
    public string Email { get; init; } = "";

    [RegularExpression("^(vi|en)$")]
    public string Locale { get; init; } = "vi";
}

public sealed class ConfirmProductEmailRecipient
{
    [Required, RegularExpression("^[0-9]{6}$")]
    public string Code { get; init; } = "";
}

public interface IProductDigestSender
{
    Task<string> SendAsync(Guid digestId, string payload, CancellationToken ct);
}

public sealed class ProductEmailSendException(string code, bool retryable) : Exception(code)
{
    public string Code { get; } = code;
    public bool Retryable { get; } = retryable;
}

public interface IProductEmailVerificationSender
{
    Task SendAsync(Guid requestId, string email, string code, string locale, CancellationToken ct);
}
