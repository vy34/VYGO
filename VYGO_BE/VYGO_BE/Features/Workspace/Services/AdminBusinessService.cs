using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Workspace.Contracts;
using VYGO.Api.Features.Workspace.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Workspace.Services;

/// <summary>Admin register of buyer/seller businesses and their suspension history.</summary>
public sealed class AdminBusinessService(VygoDbContext db, TimeProvider clock)
{
    private const int PageSize = 25;
    private const int HistoryPageSize = 20;

    public async Task<object> List(string? search, string? role, string? status, int page, CancellationToken ct)
    {
        var query = Businesses();
        if (role == UserRoles.Buyer)
            query = query.Where(x => x.IsBuyer);
        if (role == UserRoles.Seller)
            query = query.Where(x => x.IsSeller);
        if (status == "Active")
            query = query.Where(x => !x.Suspended);
        if (status == "Suspended")
            query = query.Where(x => x.Suspended);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(x =>
                x.CompanyName.Contains(term)
                || x.StoreName.Contains(term)
                || x.ContactName.Contains(term)
                || x.Email.Contains(term)
                || x.BuyerDraft.Contains(term)
                || x.SellerDraft.Contains(term)
            );
        }
        var totalCount = await query.CountAsync(ct);
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)PageSize));
        page = Math.Min(page, totalPages);
        var rows = await query
            .OrderByDescending(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .Skip((page - 1) * PageSize)
            .Take(PageSize)
            .ToListAsync(ct);
        return new
        {
            items = rows.Select(Map),
            page,
            totalCount,
            totalPages,
        };
    }

    public async Task<object?> Detail(Guid id, CancellationToken ct)
    {
        var row = await Businesses().SingleOrDefaultAsync(x => x.Id == id, ct);
        return row is null ? null : Map(row);
    }

    public async Task<object?> History(Guid id, int page, CancellationToken ct)
    {
        if (!await Businesses().AnyAsync(x => x.Id == id, ct))
            return null;
        var query = db.Set<BusinessModerationEvent>().AsNoTracking().Where(x => x.BusinessUserId == id);
        var totalCount = await query.CountAsync(ct);
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)HistoryPageSize));
        page = Math.Min(page, totalPages);
        var items = await query
            .OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id)
            .Skip((page - 1) * HistoryPageSize)
            .Take(HistoryPageSize)
            .Select(x => new
            {
                x.Id,
                x.ActorName,
                x.Action,
                x.Reason,
                x.CreatedAt,
            })
            .ToListAsync(ct);
        return new
        {
            items,
            page,
            totalCount,
            totalPages,
        };
    }

    /// <summary>
    /// Suspends or restores a business. Suspension also suspends the storefront and revokes every session;
    /// restoration brings the storefront back to its previous status.
    /// </summary>
    public async Task<ModerationOutcome> Moderate(Guid actor, Guid id, ModerateRequest request, CancellationToken ct)
    {
        if (actor == id || await IsAdmin(id, ct))
            return ModerationOutcome.Protected;
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var user = await db.Users.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (user is null || !await Businesses().AnyAsync(x => x.Id == id, ct))
            return ModerationOutcome.NotFound;
        if (user.ConcurrencyStamp != request.ExpectedVersion || user.BusinessSuspended == (request.Action == "Suspend"))
            return ModerationOutcome.Changed;
        var seller = await db.SellerProfiles.SingleOrDefaultAsync(x => x.OwnerUserId == id, ct);
        var now = clock.GetUtcNow();
        user.BusinessSuspended = request.Action == "Suspend";
        user.ConcurrencyStamp = Guid.NewGuid().ToString();
        if (user.BusinessSuspended)
        {
            user.SellerStatusBeforeSuspension = seller is null ? null : (int)seller.Status;
            if (seller is not null)
            {
                seller.Status = SellerProfileStatus.Suspended;
                seller.UpdatedAt = now;
            }
            // Revoking every session also prevents old tokens from becoming valid after restoration.
            await db
                .AuthSessions.Where(x => x.UserId == id && x.RevokedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, now), ct);
        }
        else
        {
            if (seller is not null && user.SellerStatusBeforeSuspension is int previous)
            {
                seller.Status = (SellerProfileStatus)previous;
                seller.UpdatedAt = now;
            }
            user.SellerStatusBeforeSuspension = null;
        }
        var actorName = await db.Users.Where(x => x.Id == actor).Select(x => x.DisplayName).SingleAsync(ct);
        db.Set<BusinessModerationEvent>()
            .Add(
                new()
                {
                    BusinessUserId = id,
                    ActorId = actor,
                    ActorName = actorName,
                    Action = request.Action,
                    Reason = request.Reason.Trim(),
                    CreatedAt = now,
                }
            );
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            return ModerationOutcome.Changed;
        }
        await transaction.CommitAsync(ct);
        return ModerationOutcome.Saved;
    }

    private Task<bool> IsAdmin(Guid userId, CancellationToken ct) =>
        (
            from ur in db.UserRoles
            join r in db.Roles on ur.RoleId equals r.Id
            where ur.UserId == userId && r.Name == UserRoles.Admin
            select ur
        ).AnyAsync(ct);

    private IQueryable<BusinessSource> Businesses()
    {
        var buyers =
            from ur in db.UserRoles
            join r in db.Roles on ur.RoleId equals r.Id
            where r.Name == UserRoles.Buyer
            select ur.UserId;
        var sellers =
            from ur in db.UserRoles
            join r in db.Roles on ur.RoleId equals r.Id
            where r.Name == UserRoles.Seller
            select ur.UserId;
        return from u in db.Users.AsNoTracking()
            where buyers.Contains(u.Id) || sellers.Contains(u.Id)
            from s in db.SellerProfiles.Where(s => s.OwnerUserId == u.Id).DefaultIfEmpty()
            from b in db.OnboardingRecords.Where(b => b.OwnerId == u.Id && b.Role == UserRoles.Buyer).DefaultIfEmpty()
            from o in db.OnboardingRecords.Where(o => o.OwnerId == u.Id && o.Role == UserRoles.Seller).DefaultIfEmpty()
            select new BusinessSource
            {
                Id = u.Id,
                CompanyName = u.CompanyName ?? "",
                ContactName = u.DisplayName,
                Email = u.Email ?? "",
                EmailConfirmed = u.EmailConfirmed,
                CreatedAt = u.CreatedAt,
                Suspended = u.BusinessSuspended,
                Version = u.ConcurrencyStamp ?? "",
                IsAdmin = (
                    from ur in db.UserRoles
                    join r in db.Roles on ur.RoleId equals r.Id
                    where ur.UserId == u.Id && r.Name == UserRoles.Admin
                    select ur
                ).Any(),
                IsBuyer = buyers.Contains(u.Id),
                IsSeller = sellers.Contains(u.Id),
                SellerProfileId = s == null ? null : s.Id,
                StoreName = s == null ? "" : s.DisplayName,
                Province = s == null ? "" : s.Province,
                SellerStatus = s == null ? null : (int?)s.Status,
                TrustLevel = s == null ? 0 : s.TrustLevel,
                BuyerCompleted = b != null && b.Completed,
                SellerCompleted = o != null && o.Completed,
                BuyerDraft = b == null ? "{}" : b.DraftJson,
                SellerDraft = o == null ? "{}" : o.DraftJson,
            };
    }

    /// <summary>Combines account data with the onboarding drafts into the admin view of a business.</summary>
    private static object Map(BusinessSource row)
    {
        using var buyer = Parse(row.BuyerDraft);
        using var seller = Parse(row.SellerDraft);
        var b = Section(buyer.RootElement, "profile");
        var s = Section(seller.RootElement, "company");
        object Profile(JsonElement p, bool isSeller, bool completed) =>
            new
            {
                companyName = Text(p, "companyName"),
                taxId = Text(p, "taxId"),
                registrationNumber = Text(p, "registrationNumber"),
                businessType = Text(p, "businessType"),
                country = isSeller ? "VN" : Text(p, "country"),
                province = isSeller ? row.Province : "",
                address = Text(p, isSeller ? "address" : "businessAddress"),
                website = Text(p, "website"),
                contactName = First(Text(p, "contactName"), row.ContactName),
                contactEmail = Text(p, "contactEmail"),
                phone = Text(p, "phone"),
                completed,
            };
        return new
        {
            row.Id,
            companyName = First(
                Text(s, "companyName"),
                Text(b, "companyName"),
                row.CompanyName,
                row.StoreName,
                row.ContactName
            ),
            row.ContactName,
            row.Email,
            row.EmailConfirmed,
            row.CreatedAt,
            row.IsBuyer,
            row.IsSeller,
            row.SellerProfileId,
            row.Suspended,
            row.Version,
            canModerate = !row.IsAdmin,
            row.TrustLevel,
            sellerStatus = row.SellerStatus switch
            {
                0 => "Draft",
                1 => "Published",
                2 => "Suspended",
                _ => null,
            },
            taxId = First(Text(s, "taxId"), Text(b, "taxId")),
            completed = (!row.IsBuyer || row.BuyerCompleted) && (!row.IsSeller || row.SellerCompleted),
            buyer = row.IsBuyer ? Profile(b, false, row.BuyerCompleted) : null,
            seller = row.IsSeller ? Profile(s, true, row.SellerCompleted) : null,
        };
    }

    private static string First(params string[] values) =>
        values.FirstOrDefault(x => !string.IsNullOrWhiteSpace(x)) ?? "";

    private static JsonDocument Parse(string json)
    {
        try
        {
            return JsonDocument.Parse(json);
        }
        catch (JsonException)
        {
            return JsonDocument.Parse("{}");
        }
    }

    private static JsonElement Section(JsonElement p, string key) =>
        p.ValueKind == JsonValueKind.Object && p.TryGetProperty(key, out var value) ? value : default;

    private static string Text(JsonElement p, string key) =>
        p.ValueKind == JsonValueKind.Object
        && p.TryGetProperty(key, out var value)
        && value.ValueKind == JsonValueKind.String
            ? value.GetString() ?? ""
            : "";

    private sealed class BusinessSource
    {
        public Guid Id { get; init; }
        public string CompanyName { get; init; } = "";
        public string ContactName { get; init; } = "";
        public string Email { get; init; } = "";
        public bool EmailConfirmed { get; init; }
        public bool Suspended { get; init; }
        public bool IsAdmin { get; init; }
        public string Version { get; init; } = "";
        public DateTimeOffset CreatedAt { get; init; }
        public bool IsBuyer { get; init; }
        public bool IsSeller { get; init; }
        public Guid? SellerProfileId { get; init; }
        public string StoreName { get; init; } = "";
        public string Province { get; init; } = "";
        public int? SellerStatus { get; init; }
        public int TrustLevel { get; init; }
        public bool BuyerCompleted { get; init; }
        public bool SellerCompleted { get; init; }
        public string BuyerDraft { get; init; } = "{}";
        public string SellerDraft { get; init; } = "{}";
    }
}
