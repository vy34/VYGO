using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Auth.Security;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Workspace.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Workspace.Controllers;

[ApiController, Authorize(Roles = UserRoles.Admin)]
[Route("api/v1/admin/businesses")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AdminBusinessesController(VygoDbContext db, TimeProvider clock) : ControllerBase
{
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

    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] string? search,
        [FromQuery] string? role,
        [FromQuery] int page = 1,
        CancellationToken ct = default,
        [FromQuery] string? status = null
    )
    {
        if (
            page < 1
            || page > 100000
            || search?.Length > 200
            || (role is not null and not "" and not UserRoles.Buyer and not UserRoles.Seller)
            || status is not null and not "" and not "Active" and not "Suspended"
        )
            return BadRequest();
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
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / 25d));
        page = Math.Min(page, totalPages);
        var rows = await query
            .OrderByDescending(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .Skip((page - 1) * 25)
            .Take(25)
            .ToListAsync(ct);
        return Ok(
            new
            {
                items = rows.Select(Map),
                page,
                totalCount,
                totalPages,
            }
        );
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> Detail(Guid id, CancellationToken ct)
    {
        var row = await Businesses().SingleOrDefaultAsync(x => x.Id == id, ct);
        return row is null ? NotFound() : Ok(Map(row));
    }

    [HttpGet("{id:guid}/history")]
    public async Task<IActionResult> History(Guid id, [FromQuery] int page = 1, CancellationToken ct = default)
    {
        if (page < 1 || page > 100000)
            return BadRequest();
        if (!await Businesses().AnyAsync(x => x.Id == id, ct))
            return NotFound();
        var query = db.Set<BusinessModerationEvent>().AsNoTracking().Where(x => x.BusinessUserId == id);
        var totalCount = await query.CountAsync(ct);
        var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / 20d));
        page = Math.Min(page, totalPages);
        var items = await query
            .OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id)
            .Skip((page - 1) * 20)
            .Take(20)
            .Select(x => new
            {
                x.Id,
                x.ActorName,
                x.Action,
                x.Reason,
                x.CreatedAt,
            })
            .ToListAsync(ct);
        return Ok(
            new
            {
                items,
                page,
                totalCount,
                totalPages,
            }
        );
    }

    public sealed record ModerateRequest(string Action, string Reason, string ExpectedVersion);

    [HttpPost("{id:guid}/moderation"), ValidateCsrf]
    public async Task<IActionResult> Moderate(Guid id, ModerateRequest request, CancellationToken ct)
    {
        if (
            request.Action is not "Suspend" and not "Restore"
            || string.IsNullOrWhiteSpace(request.Reason)
            || request.Reason.Trim().Length is < 5 or > 1000
            || string.IsNullOrEmpty(request.ExpectedVersion)
        )
            return BadRequest(new { errorCode = "MODERATION_INVALID" });
        var actor = Guid.Parse(User.FindFirst("sub")!.Value);
        if (actor == id)
            return StatusCode(403, new { errorCode = "BUSINESS_PROTECTED" });
        if (
            await (
                from ur in db.UserRoles
                join r in db.Roles on ur.RoleId equals r.Id
                where ur.UserId == id && r.Name == UserRoles.Admin
                select ur
            ).AnyAsync(ct)
        )
            return StatusCode(403, new { errorCode = "BUSINESS_PROTECTED" });
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var user = await db.Users.SingleOrDefaultAsync(x => x.Id == id, ct);
        if (user is null || !await Businesses().AnyAsync(x => x.Id == id, ct))
            return NotFound();
        if (user.ConcurrencyStamp != request.ExpectedVersion || user.BusinessSuspended == (request.Action == "Suspend"))
            return Conflict(new { errorCode = "BUSINESS_CHANGED" });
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
            return Conflict(new { errorCode = "BUSINESS_CHANGED" });
        }
        await transaction.CommitAsync(ct);
        return await Detail(id, ct);
    }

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
