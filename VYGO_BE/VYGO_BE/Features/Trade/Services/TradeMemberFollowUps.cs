using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class TradeService
{
    public async Task RequireActiveMemberAsync(Guid owner, CancellationToken ct)
    {
        var account = await db.MemberAccounts.AsNoTracking().SingleOrDefaultAsync(x => x.OwnerId == owner, ct);
        Require(Active(account, Now), "MEMBER_REQUIRED", 403);
    }

    public async Task<IReadOnlyList<MemberFollowUp>> UnquotedRfqFollowUpsAsync(Guid owner, CancellationToken ct)
    {
        var now = Now;
        var requests = await Owned(owner)
            .AsNoTracking()
            .Where(r =>
                r.BuyerId != owner
                && r.Kind == "Quotation"
                && (r.Status == "Open" || r.Status == "Submitted" || r.Status == "Responded")
                && !db.Set<SalesDocument>()
                    .Any(q =>
                        q.RfqId == r.Id
                        && q.RfqRevision == r.Revision
                        && q.Kind == "Quotation"
                        && (
                            q.PublicationJson != ""
                            || q.State == "Published"
                            || q.State == "Accepted"
                            || q.State == "Declined"
                        )
                    )
            )
            .OrderBy(r => r.SubmittedAt ?? r.CreatedAt)
            .ThenBy(r => r.Id)
            .Select(r => new
            {
                r.Id,
                r.Number,
                r.BuyerName,
                r.Subject,
                r.TermsJson,
            })
            .ToArrayAsync(ct);

        return requests
            .Select(r => new MemberFollowUp(
                r.Id,
                r.Number,
                r.BuyerName,
                r.Subject,
                string.IsNullOrEmpty(r.TermsJson)
                    ? null
                    : JsonSerializer.Deserialize<RfqTerms>(r.TermsJson)?.ResponseDeadline
            ))
            .Where(r => r.DueAt is null || r.DueAt > now)
            .OrderBy(r => r.DueAt ?? DateTimeOffset.MaxValue)
            .Take(10)
            .ToArray();
    }
}
