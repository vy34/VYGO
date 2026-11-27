using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Catalog.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class TradeService
{
    private Task<int> LockRfqWorkflow(CancellationToken ct) =>
        db.Database.ExecuteSqlRawAsync(
            "DECLARE @r int; EXEC @r = sp_getapplock @Resource=N'VYGO:SalesWorkflow', @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @r < 0 THROW 51001, 'Workflow busy', 1;",
            ct
        );

    private Task<int> UsedRfq(Guid buyer, DateTimeOffset start, DateTimeOffset end, CancellationToken ct) =>
        db.Rfqs.CountAsync(
            x =>
                x.BuyerId == buyer
                && x.Status != "Draft"
                && (x.SubmittedAt != null || x.Number == "")
                && (x.SubmittedAt ?? x.CreatedAt) >= start
                && (x.SubmittedAt ?? x.CreatedAt) < end,
            ct
        );

    private async Task<string> NextRfqNumber(CancellationToken ct)
    {
        // Callers hold the account/workflow transaction lock so concurrent requests cannot share a number.
        var next = await db
            .Database.SqlQueryRaw<long>(
                "SELECT COALESCE(MAX(TRY_CONVERT(bigint, [Number])), 0) + CAST(1 AS bigint) AS [Value] FROM [Rfqs]"
            )
            .SingleAsync(ct);
        return next.ToString(System.Globalization.CultureInfo.InvariantCulture);
    }

    private IReadOnlyList<string> RfqActions(Rfq r, Guid actor)
    {
        if (r.Kind == "Sample")
            return r.Status == "Draft" ? (r.BuyerId == actor ? ["Cancel"] : [])
                : r.Status is "Open" or "Submitted" or "Responded"
                    ? (r.BuyerId == actor ? ["Message", "Close", "Cancel"] : ["Message", "Respond", "Decline"])
                : [];
        if (
            r.BuyerId != actor
            && !string.IsNullOrEmpty(r.TermsJson)
            && System.Text.Json.JsonSerializer.Deserialize<RfqTerms>(r.TermsJson)?.ResponseDeadline
                is DateTimeOffset deadline
            && deadline <= Now
        )
            return r.Status is "Open" or "Submitted" or "Responded" ? ["Message", "Decline"] : [];
        if (r.Status == "Draft")
            return r.BuyerId == actor ? ["Edit", "Submit", "Cancel", "Copy"] : [];
        if (r.Status is "Open" or "Submitted" or "Responded")
            return r.BuyerId == actor
                    ? (
                        r.Status == "Submitted"
                            ? ["Message", "Amend", "Cancel", "Copy"]
                            : ["Message", "Amend", "Close", "Cancel", "Copy"]
                    )
                : r.Kind == "Sample" ? ["Respond", "Decline"]
                : ["CreateQuotation", "Respond", "Decline"];
        return r.BuyerId == actor ? ["Copy"] : [];
    }

    private static string RfqHash(object payload) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(payload))));

    private async Task<RfqResponse[]> WithQuotationProgress(RfqResponse[] rows, CancellationToken ct)
    {
        var ids = rows.Select(x => x.Id).ToArray();
        var profiles = await (
            from rfq in db.Rfqs.AsNoTracking()
            join profile in db.OnboardingRecords.AsNoTracking() on rfq.BuyerId equals profile.OwnerId
            where ids.Contains(rfq.Id) && profile.Role == "Buyer"
            select new { rfq.Id, profile.DraftJson }
        ).ToArrayAsync(ct);
        var buyerNames = profiles.ToDictionary(x => x.Id, x => CompanyNameFromBuyerProfile(x.DraftJson));
        var quotes = await db.Set<SalesDocument>()
            .AsNoTracking()
            .Where(x => ids.Contains(x.RfqId) && x.Kind == "Quotation")
            .Select(x => new
            {
                x.Id,
                x.RfqId,
                x.Revision,
                x.CreatedAt,
                x.State,
                x.PublicationJson,
            })
            .ToArrayAsync(ct);
        return rows.Select(row =>
            {
                var related = quotes.Where(x => x.RfqId == row.Id).ToArray();
                var visible = related.Where(x =>
                    !row.IsBuyer
                    || x.State is "Published" or "Accepted" or "Declined"
                    || x.PublicationJson.Length > 0 && x.State is "Superseded" or "Closed"
                );
                return row with
                {
                    BuyerName = buyerNames.GetValueOrDefault(row.Id) ?? row.BuyerName,
                    HasSentQuotation = related.Any(x =>
                        x.PublicationJson.Length > 0 || x.State is "Published" or "Accepted" or "Declined"
                    ),
                    QuotationId = visible
                        .OrderByDescending(x => x.CreatedAt)
                        .ThenByDescending(x => x.Revision)
                        .Select(x => (Guid?)x.Id)
                        .FirstOrDefault(),
                    AllowedActions =
                        related.Length > 0
                            ? row.AllowedActions.Where(x => x != "CreateQuotation").ToArray()
                            : row.AllowedActions,
                };
            })
            .ToArray();
    }

    private async Task<Guid?> ReplayRfq(Guid actor, Guid key, object payload, CancellationToken ct)
    {
        Require(key != Guid.Empty, "REQUEST_KEY_REQUIRED");
        var cmd = await db.Set<RfqCommand>().SingleOrDefaultAsync(x => x.ActorId == actor && x.Key == key, ct);
        if (cmd is null)
            return null;
        Require(cmd.Fingerprint == RfqHash(payload), "REQUEST_KEY_REUSED", 409);
        return cmd.RfqId;
    }

    private void RememberRfq(Guid actor, Guid key, object payload, Guid id)
    {
        if (key != Guid.Empty)
            db.Add(
                new RfqCommand
                {
                    ActorId = actor,
                    Key = key,
                    RfqId = id,
                    Fingerprint = RfqHash(payload),
                }
            );
    }

    private void Snapshot(Rfq r) =>
        db.Add(
            new RfqSnapshot
            {
                RfqId = r.Id,
                Revision = r.Revision,
                Subject = r.Subject,
                Message = r.Message,
                ItemsJson = r.ItemsJson,
                TermsJson = r.TermsJson,
                PublishedAt = Now,
            }
        );

    private async Task<RfqResponse> EnrichRfq(RfqResponse r, CancellationToken ct)
    {
        var versions = await db.Set<RfqSnapshot>()
            .AsNoTracking()
            .Where(x => x.RfqId == r.Id)
            .OrderBy(x => x.Revision)
            .ToListAsync(ct);
        var files = await db.Set<RfqAttachment>()
            .Where(x => x.RfqId == r.Id)
            .Select(x => new RfqFileResponse(x.Id, x.Name))
            .ToArrayAsync(ct);
        return r with
        {
            Versions = versions
                .Select(x => new RfqSnapshotResponse(
                    x.Revision,
                    x.Subject,
                    x.Message,
                    JsonSerializer.Deserialize<RfqItemRequest[]>(x.ItemsJson) ?? [],
                    string.IsNullOrEmpty(x.TermsJson) ? null : JsonSerializer.Deserialize<RfqTerms>(x.TermsJson),
                    x.PublishedAt
                ))
                .ToArray(),
            Files = files,
        };
    }

    private async Task RequireRfqQuota(Guid buyer, CancellationToken ct)
    {
        var start = MonthStart(Now);
        var used = await UsedRfq(buyer, start, start.AddMonths(1), ct);
        var account = await db.MemberAccounts.SingleOrDefaultAsync(x => x.OwnerId == buyer, ct);
        Require(used < (Active(account, Now) ? MemberLimit : FreeLimit), "RFQ_LIMIT_REACHED", 409);
    }

    private async Task ValidateRfqSubmission(Rfq r, CancellationToken ct)
    {
        Require(r.Kind != "Sample", "SAMPLE_WORKFLOW_RETIRED", 410);
        var terms = string.IsNullOrEmpty(r.TermsJson) ? null : JsonSerializer.Deserialize<RfqTerms>(r.TermsJson);
        var items = JsonSerializer.Deserialize<RfqItemRequest[]>(r.ItemsJson) ?? [];
        Require(
            r.Subject.Trim().Length is >= 3 and <= 200
                && r.Message.Trim().Length is >= 10 and <= 3000
                && items.Length is >= 1 and <= 20,
            "RFQ_INVALID"
        );
        Require(terms is not null && terms.Destination.Trim().Length > 0, "RFQ_TERMS_REQUIRED");
        Require(terms!.ResponseDeadline is null || terms.ResponseDeadline > Now, "RFQ_DEADLINE_INVALID");
        Require(
            terms.Incoterm.Length == 0
                || new[] { "EXW", "FCA", "CPT", "CIP", "DAP", "DPU", "DDP", "FAS", "FOB", "CFR", "CIF" }.Contains(
                    terms.Incoterm
                )
                    && terms.IncotermPlace.Trim().Length > 0,
            "INCOTERM_INVALID"
        );
        Require(
            terms.ContactEmail.Length == 0 || System.Net.Mail.MailAddress.TryCreate(terms.ContactEmail, out _),
            "RFQ_CONTACT_INVALID"
        );
        Require(
            items.All(i =>
                i.Name.Trim().Length >= 2
                && i.Quantity is >= .001m and <= 1_000_000_000m
                && decimal.Round(i.Quantity, 3) == i.Quantity
            ),
            "RFQ_ITEMS_INVALID"
        );
        Require(r.Seller.Status == SellerProfileStatus.Published, "SELLER_UNAVAILABLE", 409);
        Require(
            await db.OnboardingRecords.AnyAsync(x => x.OwnerId == r.BuyerId && x.Role == "Buyer" && x.Completed, ct),
            "BUYER_ONBOARDING_REQUIRED",
            409
        );
        Require(r.Kind != "Sample" || items.Length == 1 && items[0].ProductId != null, "SAMPLE_PRODUCT_REQUIRED");
        foreach (var item in items.Where(x => x.ProductId != null))
        {
            var p = await db.Products.SingleOrDefaultAsync(
                x =>
                    x.Id == item.ProductId
                    && x.SellerProfileId == r.SellerProfileId
                    && x.Status == ProductStatus.Published,
                ct
            );
            Require(p is not null, "PRODUCT_UNAVAILABLE", 404);
            if (r.Kind == "Sample")
                Require(
                    JsonSerializer
                        .Deserialize<VYGO.Api.Features.Catalog.Contracts.ProductContent>(p!.ContentJson)
                        ?.SamplesAvailable == true,
                    "SAMPLES_UNAVAILABLE",
                    409
                );
        }
    }

    public async Task<RfqResponse> SaveDraftAsync(
        Guid owner,
        Guid? id,
        SaveRfqDraftRequest request,
        CancellationToken ct
    )
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockRfqWorkflow(ct);
        await LockAccount(owner, ct);
        Require(request.Kind != "Sample", "SAMPLE_WORKFLOW_RETIRED", 410);
        var payload = new { id, request };
        if (await ReplayRfq(owner, request.RequestKey, payload, ct) is Guid previous)
            return await GetAsync(owner, previous, ct);
        Rfq r;
        if (id is Guid value)
        {
            r =
                await Owned(owner)
                    .Include(x => x.Seller)
                    .Include(x => x.Events)
                    .SingleOrDefaultAsync(x => x.Id == value, ct) ?? throw new TradeException("RFQ_NOT_FOUND", 404);
            Require(r.BuyerId == owner, "RFQ_ACTION_FORBIDDEN", 403);
            Require(request.ExpectedVersion == Convert.ToBase64String(r.RowVersion), "REQUEST_CHANGED", 409);
            Require(r.SellerProfileId == request.SellerId && r.Kind == request.Kind, "RFQ_PARTNER_IMMUTABLE", 409);
            Require(
                request.PublishRevision ? r.Status is "Open" or "Submitted" or "Responded" : r.Status == "Draft",
                "RFQ_STATE_INVALID",
                409
            );
            if (request.PublishRevision)
            {
                Require(r.Revision < 50, "RFQ_REVISION_LIMIT", 409);
                Require(
                    !await db.Set<SalesDocument>()
                        .AnyAsync(
                            x =>
                                x.RfqId == value
                                && (
                                    x.State == "Accepted"
                                    || (x.Kind == "Order" || x.Kind == "Contract") && x.State != "Cancelled"
                                ),
                            ct
                        ),
                    "RFQ_HAS_COMMITMENT",
                    409
                );
                if (!await db.Set<RfqSnapshot>().AnyAsync(x => x.RfqId == value && x.Revision == r.Revision, ct))
                    Snapshot(r);
                r.Revision++;
            }
        }
        else
        {
            Require(!request.PublishRevision, "RFQ_STATE_INVALID", 409);
            Require(
                await db.Rfqs.CountAsync(x => x.BuyerId == owner && x.Status == "Draft", ct) < 50,
                "RFQ_DRAFT_LIMIT",
                409
            );
            var seller = await db.SellerProfiles.SingleOrDefaultAsync(
                x => x.Id == request.SellerId && x.Status == SellerProfileStatus.Published,
                ct
            );
            Require(seller is not null, "SELLER_UNAVAILABLE", 404);
            Require(seller!.OwnerUserId != owner, "SELF_RFQ_FORBIDDEN", 403);
            r = new Rfq
            {
                BuyerId = owner,
                SellerProfileId = seller.Id,
                Seller = seller,
                BuyerName = await BuyerCompanyName(owner, ct),
                SellerName = seller.DisplayName,
                Kind = request.Kind,
                RequestKey = request.RequestKey,
                Number = await NextRfqNumber(ct),
                Status = "Draft",
                CreatedAt = Now,
                UpdatedAt = Now,
            };
            db.Add(r);
        }
        Require(
            request.Items.All(x => x.Quantity >= 0 && decimal.Round(x.Quantity, 3) == x.Quantity),
            "RFQ_ITEMS_INVALID"
        );
        if (id is not null && r.Status == "Draft")
            r.BuyerName = await BuyerCompanyName(owner, ct);
        r.Subject = request.Subject.Trim();
        r.Message = request.Message.Trim();
        r.ItemsJson = JsonSerializer.Serialize(request.Items);
        r.TermsJson = JsonSerializer.Serialize(request.Terms);
        r.RequestFingerprint = RfqHash(request);
        r.UpdatedAt = Now;
        if (request.PublishRevision)
        {
            await ValidateRfqSubmission(r, ct);
            Snapshot(r);
            db.Add(
                new MarketplaceNotice
                {
                    UserId = r.Seller.OwnerUserId,
                    RfqId = r.Id,
                    Title = "RFQ Revise · " + r.Number,
                    CreatedAt = Now,
                }
            );
        }
        db.RfqEvents.Add(
            new()
            {
                RfqId = r.Id,
                ActorId = owner,
                ActorRole = "Buyer",
                Action = request.PublishRevision ? "Revise" : "SaveDraft",
                Message = request.PublishRevision ? $"Revision {r.Revision}" : "",
                CreatedAt = Now,
            }
        );
        RememberRfq(owner, request.RequestKey, payload, r.Id);
        await Save(ct);
        await tx.CommitAsync(ct);
        return await GetAsync(owner, r.Id, ct);
    }

    public async Task<RfqFileResponse> UploadRfqAsync(
        Guid owner,
        Guid id,
        string name,
        string type,
        byte[] content,
        CancellationToken ct
    )
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await LockRfqWorkflow(ct);
        var r =
            await Owned(owner).SingleOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new TradeException("RFQ_NOT_FOUND", 404);
        Require(r.BuyerId == owner && r.Status == "Draft", "RFQ_FILE_LOCKED", 409);
        Require(content.Length is > 4 and <= 5_000_000 && name.Length is > 0 and <= 200, "FILE_INVALID");
        var valid =
            type == "application/pdf" && content.AsSpan(0, 4).SequenceEqual("%PDF"u8)
            || type == "image/png"
                && content.Length >= 8
                && content.AsSpan(0, 8).SequenceEqual(new byte[] { 137, 80, 78, 71, 13, 10, 26, 10 })
            || type == "image/jpeg" && content[0] == 255 && content[1] == 216 && content[2] == 255;
        Require(valid, "FILE_INVALID");
        Require(await db.Set<RfqAttachment>().CountAsync(x => x.RfqId == id, ct) < 10, "FILE_LIMIT");
        var file = new RfqAttachment
        {
            RfqId = id,
            Name = Path.GetFileName(name),
            ContentType = type,
            Content = content,
        };
        db.Add(file);
        r.UpdatedAt = Now;
        await Save(ct);
        await tx.CommitAsync(ct);
        return new(file.Id, file.Name);
    }

    public async Task<(string Name, string Type, byte[] Content)> RfqFileAsync(
        Guid owner,
        Guid id,
        Guid file,
        CancellationToken ct
    )
    {
        Require(await Owned(owner).AnyAsync(x => x.Id == id, ct), "RFQ_NOT_FOUND", 404);
        var f =
            await db.Set<RfqAttachment>().SingleOrDefaultAsync(x => x.RfqId == id && x.Id == file, ct)
            ?? throw new TradeException("FILE_NOT_FOUND", 404);
        return (f.Name, f.ContentType, f.Content);
    }
}
