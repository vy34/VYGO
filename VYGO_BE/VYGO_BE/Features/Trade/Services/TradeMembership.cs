using System.Data;
using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class TradeService
{
    public async Task<MembershipResponse> MembershipAsync(Guid owner, CancellationToken ct)
    {
        var now = Now;
        var account = await db.MemberAccounts.AsNoTracking().SingleOrDefaultAsync(x => x.OwnerId == owner, ct);
        var active = Active(account, now);
        var start = MonthStart(now);
        var end = start.AddMonths(1);
        var used = await UsedRfq(owner, start, end, ct);
        return new(
            active ? "MemberDemo" : "Free",
            active,
            active ? account!.MemberUntil : null,
            used,
            active ? MemberLimit : FreeLimit,
            active ? 20 : 5,
            active,
            start.ToString("yyyy-MM", CultureInfo.InvariantCulture)
        );
    }

    public async Task<MembershipResponse> ActivateAsync(Guid owner, ActivateMemberRequest request, CancellationToken ct)
    {
        Require(request.ConfirmDemo, "DEMO_CONFIRMATION_REQUIRED");
        await using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        await LockAccount(owner, ct);
        var account = await db.MemberAccounts.SingleOrDefaultAsync(x => x.OwnerId == owner, ct);
        if (account is null)
        {
            account = new() { OwnerId = owner };
            db.MemberAccounts.Add(account);
        }
        if (!Active(account, Now))
        {
            account.MemberUntil = Now.AddDays(30);
            Event(owner, "DemoActivated");
        }
        await Save(ct);
        await tx.CommitAsync(ct);
        return await MembershipAsync(owner, ct);
    }

    private async Task<string> BuyerCompanyName(Guid owner, CancellationToken ct)
    {
        var json = await db
            .OnboardingRecords.AsNoTracking()
            .Where(x => x.OwnerId == owner && x.Role == "Buyer")
            .Select(x => x.DraftJson)
            .SingleOrDefaultAsync(ct);
        var companyName = CompanyNameFromBuyerProfile(json);
        if (companyName is not null)
            return companyName;
        var user = await db.Users.AsNoTracking().SingleAsync(x => x.Id == owner, ct);
        return string.IsNullOrWhiteSpace(user.CompanyName) ? user.DisplayName : user.CompanyName.Trim();
    }

    internal static string? CompanyNameFromBuyerProfile(string? json)
    {
        if (json is null)
            return null;
        using var draft = JsonDocument.Parse(json);
        return
            draft.RootElement.ValueKind == JsonValueKind.Object
            && draft.RootElement.TryGetProperty("profile", out var profile)
            && profile.ValueKind == JsonValueKind.Object
            && profile.TryGetProperty("companyName", out var company)
            && company.ValueKind == JsonValueKind.String
            && !string.IsNullOrWhiteSpace(company.GetString())
            ? company.GetString()!.Trim()
            : null;
    }
}
