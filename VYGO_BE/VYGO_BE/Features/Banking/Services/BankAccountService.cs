using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Banking.Contracts;
using VYGO.Api.Features.Banking.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Shared.Persistence;
using static VYGO.Api.Features.Banking.Services.BankHubPayload;

namespace VYGO.Api.Features.Banking.Services;

public sealed class BankAccountService(
    VygoDbContext db,
    IBankHubClient provider,
    IConfiguration config,
    SePayWebhookSettings? webhooks = null,
    SePayWebhookClient? webhookClient = null
)
{
    public bool Enabled => config.GetValue<bool>("BankHub:Enabled");
    public bool UsesSePayWebhooks(Guid seller) => webhooks?.ForSeller(seller) != null;

    public void RequireEnabled()
    {
        if (!Enabled)
            throw new TradeException("BANK_AUTOMATION_DISABLED", 409);
    }

    public static Task<int> Lock(VygoDbContext db, CancellationToken ct) =>
        db.Database.ExecuteSqlRawAsync(
            "DECLARE @r int; EXEC @r = sp_getapplock @Resource=N'VYGO:Banking', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @r < 0 THROW 51001, 'Banking busy', 1;",
            ct
        );

    /// <summary>True once the platform (VYGO) bank company has been linked.</summary>
    public Task<bool> PlatformLinkedAsync(CancellationToken ct) =>
        db.Set<BankCompany>().AnyAsync(x => x.IsPlatform, ct);

    /// <summary>The account owner id of the platform bank company, or null before it is linked.</summary>
    public Task<Guid?> LinkedPlatformOwnerAsync(CancellationToken ct) =>
        db.Set<BankCompany>().Where(x => x.IsPlatform).Select(x => (Guid?)x.SellerId).SingleOrDefaultAsync(ct);

    public Task<SellerBankAccount?> DefaultActiveAccountAsync(Guid owner, CancellationToken ct) =>
        db.Set<SellerBankAccount>()
            .SingleOrDefaultAsync(x => x.SellerId == owner && x.IsDefault && x.Status == "Active", ct);

    public async Task<IReadOnlyList<BankAccountResponse>> ListAsync(Guid seller, CancellationToken ct)
    {
        var liveAccount = webhooks?.AccountXid(seller);
        return (
            await db.Set<SellerBankAccount>()
                .Where(x => x.SellerId == seller && (liveAccount != null
                    ? x.BankAccountXid == liveAccount
                    : !x.BankAccountXid.StartsWith(SePayWebhookSettings.AccountPrefix)))
                .OrderByDescending(x => x.IsDefault)
                .ThenBy(x => x.BankName)
                .ToArrayAsync(ct)
        )
            .Select(x => new BankAccountResponse(
                x.Id,
                x.BankName,
                "•••• " + x.AccountNumber[^Math.Min(4, x.AccountNumber.Length)..],
                x.AccountHolder,
                x.Status,
                x.IsDefault,
                x.VerifiedAt
            ))
            .ToArray();
    }

    public async Task<Guid> PlatformOwnerAsync(Guid admin, CancellationToken ct, bool requireLinked = false)
    {
        if (
            !await (
                from grant in db.UserRoles
                join role in db.Roles on grant.RoleId equals role.Id
                where grant.UserId == admin && role.Name == "Admin"
                select grant.UserId
            ).AnyAsync(ct)
        )
            throw new TradeException("MARKETPLACE_ADMIN_REQUIRED", 403);
        var owner = await db.Set<BankCompany>()
            .Where(x => x.IsPlatform)
            .Select(x => (Guid?)x.SellerId)
            .SingleOrDefaultAsync(ct);
        if (owner == null && requireLinked)
            throw new TradeException("BANK_ACCOUNT_UNAVAILABLE", 409);
        return owner ?? admin;
    }

    public async Task<BankLinkResponse> LinkAsync(
        Guid seller,
        Guid? unlink,
        CancellationToken ct,
        bool platform = false
    )
    {
        RequireEnabled();
        if (!platform && UsesSePayWebhooks(seller))
            throw new TradeException("BANK_ACCOUNT_MANAGED", 409);
        var actor = seller;
        var profile = await db.SellerProfiles.SingleOrDefaultAsync(x => x.OwnerUserId == seller, ct);
        if (
            !platform
            && (
                profile == null
                || profile.Status == SellerProfileStatus.Suspended
                || profile.TrustLevel < config.GetValue("BankHub:MinimumTrustLevel", 1)
            )
        )
            throw new TradeException("BANK_VERIFICATION_REQUIRED", 403);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(db, ct);
        if (platform)
            seller = await PlatformOwnerAsync(seller, ct, requireLinked: unlink != null);
        var company = await db.Set<BankCompany>().SingleOrDefaultAsync(x => x.SellerId == seller, ct);
        if (company != null && company.IsPlatform != platform)
            throw new TradeException("BANK_COMPANY_REVIEW_REQUIRED", 409);
        if (company == null || company.CompanyXid.StartsWith(SePayWebhookSettings.AccountPrefix, StringComparison.Ordinal))
        {
            var xid = await provider.EnsureCompanyAsync(seller, ct);
            if (string.IsNullOrWhiteSpace(xid))
                throw new TradeException("BANK_PROVIDER_UNAVAILABLE", 503);
            if (company == null)
            {
                company = new() { SellerId = seller, IsPlatform = platform };
                db.Add(company);
            }
            company.CompanyXid = xid;
        }
        SellerBankAccount? account = null;
        if (unlink != null)
        {
            account =
                await db.Set<SellerBankAccount>().SingleOrDefaultAsync(x => x.Id == unlink && x.SellerId == seller
                    && !x.BankAccountXid.StartsWith(SePayWebhookSettings.AccountPrefix), ct)
                ?? throw new TradeException("BANK_ACCOUNT_NOT_FOUND", 404);
            // Stop issuing new requests as soon as unlink is initiated.
            account.Status = "Suspended";
            account.IsDefault = false;
        }
        else if (
            await db.Set<SellerBankAccount>().CountAsync(x => x.SellerId == seller && x.Status == "Active", ct) >= 10
        )
            throw new TradeException("BANK_ACCOUNT_LIMIT", 409);
        var purpose = unlink == null ? "LINK_BANK_ACCOUNT" : "UNLINK_BANK_ACCOUNT";
        var link = await provider.LinkAsync(company.CompanyXid, purpose, account?.BankAccountXid, ct, platform);
        db.Add(
            new BankLinkSession
            {
                SellerId = seller,
                Purpose = purpose,
                BankAccountXid = account?.BankAccountXid,
                ProviderReference = link.Xid,
                CreatedAt = DateTimeOffset.UtcNow,
                ExpiresAt = link.ExpiresAt,
            }
        );
        db.Add(
            new BankAuditEvent
            {
                ActorId = actor,
                ResourceId = account?.Id ?? seller,
                Action = purpose,
            }
        );
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(link.HostedLinkUrl, link.ExpiresAt);
    }

    public async Task SetDefaultAsync(Guid seller, Guid id, CancellationToken ct, Guid? actor = null)
    {
        RequireEnabled();
        if (UsesSePayWebhooks(seller))
            throw new TradeException("BANK_ACCOUNT_MANAGED", 409);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(db, ct);
        var accounts = await db.Set<SellerBankAccount>().Where(x => x.SellerId == seller).ToArrayAsync(ct);
        var selected =
            accounts.SingleOrDefault(x => x.Id == id && x.Status == "Active"
                && !x.BankAccountXid.StartsWith(SePayWebhookSettings.AccountPrefix, StringComparison.Ordinal))
            ?? throw new TradeException("BANK_ACCOUNT_NOT_FOUND", 404);
        foreach (var a in accounts)
            a.IsDefault = false;
        await db.SaveChangesAsync(ct);
        selected.IsDefault = true;
        db.Add(
            new BankAuditEvent
            {
                ActorId = actor ?? seller,
                ResourceId = id,
                Action = "SetDefaultBankAccount",
            }
        );
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task SyncAsync(Guid seller, CancellationToken ct)
    {
        RequireEnabled();
        var company = await db.Set<BankCompany>().AsNoTracking().SingleOrDefaultAsync(x => x.SellerId == seller, ct);
        if (company == null || UsesSePayWebhooks(seller)
            || company.CompanyXid.StartsWith(SePayWebhookSettings.AccountPrefix, StringComparison.Ordinal))
            return;
        // Fetch complete paginated data before changing local state. A partial provider failure cannot unlink accounts.
        var profile = await db.SellerProfiles.AsNoTracking().SingleOrDefaultAsync(x => x.OwnerUserId == seller, ct);
        var eligible =
            (
                company.IsPlatform
                || profile != null
                    && profile.Status != SellerProfileStatus.Suspended
                    && profile.TrustLevel >= config.GetValue("BankHub:MinimumTrustLevel", 1)
            ) && !await db.Users.AnyAsync(x => x.Id == seller && x.BusinessSuspended, ct);
        var remote = eligible ? await provider.AccountsAsync(company.CompanyXid, ct) : [];
        if (remote.Any(x => Text(x, "company_xid") != company.CompanyXid))
            throw new TradeException("BANK_COMPANY_REVIEW_REQUIRED", 409);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(db, ct);
        var accounts = await db.Set<SellerBankAccount>().Where(x => x.SellerId == seller).ToListAsync(ct);
        foreach (var old in accounts.Where(x => x.BankAccountXid.StartsWith(SePayWebhookSettings.AccountPrefix, StringComparison.Ordinal)))
            old.IsDefault = false;
        accounts.RemoveAll(x => x.BankAccountXid.StartsWith(SePayWebhookSettings.AccountPrefix, StringComparison.Ordinal));
        var sessions = await db.Set<BankLinkSession>()
            .Where(x => x.SellerId == seller && x.Status == "Initiated")
            .ToArrayAsync(ct);
        var now = DateTimeOffset.UtcNow;
        foreach (var a in accounts)
        {
            a.Status = "Unlinked";
        }
        foreach (var item in remote)
        {
            var xid = Text(item, "xid");
            var number = Text(item, "account_number");
            var holder = Text(item, "account_holder_name");
            var bin = Text(item, "bank_bin");
            if (
                xid.Length is 0 or > 100
                || number.Length is 0 or > 100
                || holder.Length is 0 or > 200
                || bin.Length > 20
                || Text(item, "brand_name").Length > 100
            )
                throw new TradeException("BANK_PROVIDER_UNAVAILABLE", 503);
            var a = accounts.SingleOrDefault(x => x.BankAccountXid == xid);
            if (a == null)
            {
                a = new()
                {
                    SellerId = seller,
                    CompanyXid = company.CompanyXid,
                    BankAccountXid = xid,
                };
                db.Add(a);
                accounts.Add(a);
            }
            a.BankName = Text(item, "brand_name");
            a.BankBin = bin;
            a.AccountNumber = number;
            a.AccountHolder = holder;
            a.Status = Flag(item, "active") && Flag(item, "bank_api_connected") ? "Active" : "Suspended";
            // A pending unlink remains blocked for new requests until that hosted flow expires or completes.
            if (
                sessions.Any(s => s.Purpose == "UNLINK_BANK_ACCOUNT" && s.BankAccountXid == xid && s.ExpiresAt > now)
                && a.Status == "Active"
            )
                a.Status = "Suspended";
            a.VerifiedAt = now;
        }
        foreach (var a in accounts.Where(x => x.Status != "Active"))
            a.IsDefault = false;
        await db.SaveChangesAsync(ct);
        if (!accounts.Any(x => x.IsDefault))
        {
            var first = accounts.FirstOrDefault(x => x.Status == "Active");
            if (first != null)
                first.IsDefault = true;
        }
        foreach (var s in sessions)
        {
            if (s.ExpiresAt <= now)
                s.Status = "Expired";
            else if (
                s.Purpose == "UNLINK_BANK_ACCOUNT"
                && !remote.Any(x => Text(x, "xid") == s.BankAccountXid && Flag(x, "active"))
            )
                s.Status = "Completed";
            else if (s.Purpose == "LINK_BANK_ACCOUNT" && accounts.Any(x => x.Status == "Active"))
                s.Status = "Completed";
        }
        var tracked = await db.Set<BankCompany>().SingleAsync(x => x.SellerId == seller, ct);
        tracked.LastSyncAt = now;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task SyncOrderAccountAsync(Guid seller, CancellationToken ct)
    {
        var xid = webhooks?.AccountXid(seller);
        if (xid == null)
        {
            await SyncAsync(seller, ct);
            return;
        }
        var minimumTrust = config.GetValue("BankHub:MinimumTrustLevel", 1);
        if (!await db.SellerProfiles.AnyAsync(x => x.OwnerUserId == seller
            && x.Status != SellerProfileStatus.Suspended
            && x.TrustLevel >= minimumTrust, ct)
            || await db.Users.AnyAsync(x => x.Id == seller && x.BusinessSuspended, ct))
            throw new TradeException("BANK_VERIFICATION_REQUIRED", 403);

        var freshAfter = DateTimeOffset.UtcNow.AddMinutes(-5);
        if (await db.Set<SellerBankAccount>().AnyAsync(x => x.SellerId == seller && x.BankAccountXid == xid
            && x.IsDefault && x.Status == "Active" && x.VerifiedAt > freshAfter, ct))
            return;

        var verified = await webhookClient!.AccountAsync(seller, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(db, ct);
        var company = await db.Set<BankCompany>().SingleOrDefaultAsync(x => x.SellerId == seller, ct);
        if (company?.IsPlatform == true || await db.Set<SellerBankAccount>().AnyAsync(x => x.SellerId != seller
            && (x.BankAccountXid == xid || x.BankAccountXid.StartsWith(SePayWebhookSettings.AccountPrefix)
                && x.Status == "Active" && x.BankBin == verified.BankBin && x.AccountNumber == verified.AccountNumber), ct))
            throw new TradeException("BANK_COMPANY_REVIEW_REQUIRED", 409);
        if (company == null)
        {
            company = new() { SellerId = seller, CompanyXid = SePayWebhookSettings.AccountPrefix + seller.ToString("N") };
            db.Add(company);
        }
        var accounts = await db.Set<SellerBankAccount>().Where(x => x.SellerId == seller).ToArrayAsync(ct);
        var account = accounts.SingleOrDefault(x => x.BankAccountXid == xid);
        foreach (var old in accounts.Where(x => x.IsDefault && x.Id != account?.Id))
            old.IsDefault = false;
        await db.SaveChangesAsync(ct);
        if (account == null)
        {
            account = verified;
            account.CompanyXid = company.CompanyXid;
            db.Add(account);
        }
        account.AccountNumber = verified.AccountNumber;
        account.AccountHolder = verified.AccountHolder;
        account.BankName = verified.BankName;
        account.BankBin = verified.BankBin;
        account.Status = "Active";
        account.IsDefault = true;
        account.VerifiedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }
}
