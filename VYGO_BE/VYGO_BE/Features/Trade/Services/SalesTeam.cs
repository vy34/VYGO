using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    public async Task<IReadOnlyList<SalesTeamResponse>> TeamAsync(Guid actor, CancellationToken ct)
    {
        var myOrgs = db.Set<SalesTeamMember>()
            .Where(x => x.UserId == actor && x.Active && x.Accepted)
            .Select(x => x.OrganizationId);
        var rows = await db.Set<SalesTeamMember>()
            .Where(x => x.OrganizationId == actor || x.UserId == actor || myOrgs.Contains(x.OrganizationId))
            .ToArrayAsync(ct);
        var orgs = rows.Where(x => x.UserId == actor && x.Active && x.Accepted)
            .Select(x => x.OrganizationId)
            .Append(actor)
            .Distinct()
            .ToArray();
        var owners = await db
            .Users.Where(x => orgs.Contains(x.Id))
            .Select(x => new SalesTeamResponse(x.Id, x.Id, x.CompanyName ?? x.DisplayName, "Owner", true, true))
            .ToArrayAsync(ct);
        return owners
            .Concat(
                rows.Select(x => new SalesTeamResponse(
                    x.OrganizationId,
                    x.UserId,
                    x.Name,
                    x.Role,
                    x.Accepted,
                    x.Active
                ))
            )
            .ToArray();
    }

    public async Task<IReadOnlyList<SalesTeamResponse>> InviteAsync(
        Guid actor,
        SalesTeamRequest r,
        CancellationToken ct
    )
    {
        Need(
            r.OrganizationId == actor && await db.SellerProfiles.AnyAsync(x => x.OwnerUserId == actor, ct),
            "SALES_FORBIDDEN",
            403
        );
        var user = await db.Users.SingleOrDefaultAsync(x => x.NormalizedEmail == r.Email.ToUpperInvariant(), ct);
        Need(user is not null && user.Id != actor, "TEAM_ACCOUNT_UNAVAILABLE", 400);
        var row = await db.Set<SalesTeamMember>()
            .SingleOrDefaultAsync(x => x.OrganizationId == actor && x.UserId == user!.Id, ct);
        if (row is null)
        {
            row = new()
            {
                OrganizationId = actor,
                UserId = user!.Id,
                Name = user.CompanyName ?? user.DisplayName,
            };
            db.Add(row);
        }
        row.Role = r.Role;
        row.Active = r.Active;
        row.Accepted = false;
        await db.SaveChangesAsync(ct);
        return await TeamAsync(actor, ct);
    }

    public async Task<IReadOnlyList<SalesTeamResponse>> JoinAsync(Guid actor, Guid organization, CancellationToken ct)
    {
        var row = await db.Set<SalesTeamMember>()
            .SingleOrDefaultAsync(x => x.OrganizationId == organization && x.UserId == actor && x.Active, ct);
        Need(row is not null, "TEAM_INVITATION_NOT_FOUND", 404);
        row!.Accepted = true;
        await db.SaveChangesAsync(ct);
        return await TeamAsync(actor, ct);
    }

    public async Task<IReadOnlyList<SalesTeamResponse>> RevokeAsync(Guid actor, Guid user, CancellationToken ct)
    {
        var row = await db.Set<SalesTeamMember>()
            .SingleOrDefaultAsync(x => x.OrganizationId == actor && x.UserId == user, ct);
        Need(row is not null, "TEAM_INVITATION_NOT_FOUND", 404);
        row!.Active = false;
        row.Accepted = false;
        await db.SaveChangesAsync(ct);
        return await TeamAsync(actor, ct);
    }
}
