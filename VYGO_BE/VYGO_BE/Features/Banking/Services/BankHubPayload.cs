using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Banking.Services;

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

public static partial class BankHubPayload
{
    public static string PlainText(string value) =>
        new string(
            value
                .Normalize(NormalizationForm.FormD)
                .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
                .ToArray()
        )
            .Replace('đ', 'd')
            .Replace('Đ', 'D')
            .Normalize(NormalizationForm.FormC);

    public static bool ContainsMemo(string content, string memo)
    {
        static string Normalize(string value) =>
            Regex.Replace(PlainText(value).ToUpperInvariant(), "[^A-Z0-9]+", " ").Trim();
        var tokens = Normalize(memo).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (tokens.Length == 0)
            return false;
        return Regex.IsMatch(
            Normalize(content),
            @"(?<![A-Z0-9])" + string.Join(@"\s*", tokens.Select(Regex.Escape)) + @"(?![A-Z0-9])",
            RegexOptions.CultureInvariant,
            TimeSpan.FromMilliseconds(100)
        );
    }

    public static string Text(JsonElement json, string key) =>
        json.TryGetProperty(key, out var v) && v.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined)
            ? v.ToString()
            : "";

    public static bool Flag(JsonElement json, string key) => Text(json, key) is "1" or "true";

    public static DateTimeOffset Date(string value)
    {
        // Bank Hub's offset-free timestamps are in Vietnam, independent of the API host timezone.
        if (
            DateTime.TryParseExact(
                value,
                "yyyy-MM-dd HH:mm:ss",
                CultureInfo.InvariantCulture,
                DateTimeStyles.None,
                out var local
            )
        )
            return new DateTimeOffset(DateTime.SpecifyKind(local, DateTimeKind.Unspecified), TimeSpan.FromHours(7));
        if (
            Regex.IsMatch(value, @"(?:Z|[+-]\d{2}:\d{2})$", RegexOptions.CultureInvariant)
            && DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.None, out var offset)
        )
            return offset;
        throw new TradeException("BANK_PAYLOAD_INVALID", 400);
    }

    public static BankCredit Parse(JsonElement json)
    {
        var id = Text(json, "transaction_id");
        var account = Text(json, "bank_account_xid");
        var number = Text(json, "account_number");
        var direction = Text(json, "transfer_type");
        var content = Text(json, "content");
        if (content.Length == 0)
            content = Text(json, "transaction_content");
        if (
            id.Length is 0 or > 100
            || account.Length is 0 or > 100
            || number.Length is 0 or > 100
            || content.Length > 10000
            || direction is not ("credit" or "debit")
            || !decimal.TryParse(
                Text(json, "amount"),
                NumberStyles.AllowDecimalPoint,
                CultureInfo.InvariantCulture,
                out var amount
            )
            || amount < 0
            || amount > 9999999999999999999m
            || amount != decimal.Truncate(amount)
        )
            throw new TradeException("BANK_PAYLOAD_INVALID", 400);
        var code = Text(json, "payment_code").Trim().ToUpperInvariant();
        var explicitMatch = PaymentCodes().Match(code);
        if (explicitMatch.Success && explicitMatch.Length == code.Length)
            code = CanonicalCode(explicitMatch);
        var matches = PaymentCodes().Matches(content.ToUpperInvariant()).Select(CanonicalCode).Distinct().ToArray();
        // An explicit code conflicting with the narrative is never guessed away.
        if (code.Length == 0 && matches.Length == 1)
            code = matches[0];
        if (matches.Length > 1 || code.Length > 0 && matches.Any(m => m != code))
            code = "AMBIGUOUS";
        return new(
            id,
            account,
            number,
            direction,
            amount,
            content,
            code.Length == 0 ? null : code,
            Date(Text(json, "transaction_date"))
        );
    }

    private static string CanonicalCode(Match match) =>
        match.Groups["order"].Success
            ? $"VYGO {match.Groups["order"].Value} D{match.Groups["line"].Value} {match.Groups["token"].Value}"
            : match.Value;

    [GeneratedRegex(
        @"(?<![A-Z0-9])VYGO(?:[A-F0-9]{24}|\s*(?<order>ORD[0-9]{1,12})\s*D(?<line>[0-9]{1,2})\s*(?<token>[A-F0-9]{12}))(?![A-Z0-9])",
        RegexOptions.CultureInvariant
    )]
    private static partial Regex PaymentCodes();
}
