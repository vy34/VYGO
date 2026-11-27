using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private async Task RequireNewQuotationChain(Guid rfqId, CancellationToken ct) =>
        Need(
            !await db.Set<SalesDocument>().AnyAsync(x => x.RfqId == rfqId && x.Kind == "Quotation", ct),
            "RFQ_QUOTATION_EXISTS"
        );

    // Both reservations and ordinary creation hold the sales workflow transaction lock.
    private async Task<string> NextSalesNumber(Guid organization, string kind, CancellationToken ct)
    {
        var next = await db
            .Database.SqlQueryRaw<long>(
                """
                SELECT COALESCE(MAX([N]), CAST(0 AS bigint)) + 1 AS [Value] FROM (
                    SELECT TRY_CONVERT(bigint, SUBSTRING([Number], CHARINDEX('-', [Number]) + 1, 40)) AS [N]
                    FROM [SalesDocument] WHERE [OrganizationId] = {0} AND [Kind] = {1}
                    UNION ALL
                    SELECT TRY_CONVERT(bigint, SUBSTRING([Number], CHARINDEX('-', [Number]) + 1, 40)) AS [N]
                    FROM [SalesNumberReservation] WHERE [OrganizationId] = {0} AND [Kind] = {1}
                ) AS [Numbers]
                """,
                organization,
                kind
            )
            .SingleAsync(ct);
        return $"{kind[..Math.Min(3, kind.Length)].ToUpperInvariant()}-{next:D7}";
    }

    public async Task<SalesNumberResponse> ReserveQuotationNumberAsync(
        Guid actor,
        ReserveQuotationNumberRequest request,
        CancellationToken ct
    )
    {
        Need(request.RequestKey != Guid.Empty, "REQUEST_KEY_REQUIRED", 400);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var previous = await db.Set<SalesNumberReservation>()
            .SingleOrDefaultAsync(x => x.ActorId == actor && x.Key == request.RequestKey, ct);
        if (previous != null)
        {
            Need(previous.Kind == "Quotation" && previous.RfqId == request.RfqId, "REQUEST_KEY_REUSED");
            return new(previous.Key, previous.Number);
        }
        var rfq = await db.Rfqs.Include(x => x.Seller).SingleOrDefaultAsync(x => x.Id == request.RfqId, ct);
        Need(rfq != null && rfq.Kind != "Sample", "RFQ_NOT_FOUND", 404);
        var organization = rfq!.Seller.OwnerUserId;
        Need(await Role(actor, organization, ct) != null, "SALES_FORBIDDEN", 403);
        Need(rfq.Seller.Status != SellerProfileStatus.Suspended, "SELLER_SUSPENDED", 403);
        Need(rfq.Status is "Open" or "Submitted" or "Responded", "SOURCE_UNAVAILABLE");
        await RequireNewQuotationChain(rfq.Id, ct);
        var row = new SalesNumberReservation
        {
            ActorId = actor,
            Key = request.RequestKey,
            OrganizationId = organization,
            RfqId = rfq.Id,
            Number = await NextSalesNumber(organization, "Quotation", ct),
            CreatedAt = Now,
        };
        db.Add(row);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(row.Key, row.Number);
    }

    public async Task<SalesNumberResponse> ReserveContractNumberAsync(
        Guid actor,
        ReserveContractNumberRequest request,
        CancellationToken ct
    )
    {
        Need(request.RequestKey != Guid.Empty, "REQUEST_KEY_REQUIRED", 400);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(ct);
        var source = await Owned(actor, request.SourceId, ct);
        Need(await Role(actor, source.OrganizationId, ct) != null, "SALES_FORBIDDEN", 403);
        var previous = await db.Set<SalesNumberReservation>()
            .SingleOrDefaultAsync(x => x.ActorId == actor && x.Key == request.RequestKey, ct);
        if (previous != null)
        {
            Need(
                previous.Kind == "Contract"
                    && previous.RfqId == source.RfqId
                    && previous.OrganizationId == source.OrganizationId,
                "REQUEST_KEY_REUSED"
            );
            return new(previous.Key, previous.Number);
        }
        Need((await Actions(source, actor, ct)).Contains("Create:Contract"), "SOURCE_UNAVAILABLE");
        var row = new SalesNumberReservation
        {
            ActorId = actor,
            Key = request.RequestKey,
            OrganizationId = source.OrganizationId,
            RfqId = source.RfqId,
            Kind = "Contract",
            Number = await NextSalesNumber(source.OrganizationId, "Contract", ct),
            CreatedAt = Now,
        };
        db.Add(row);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(row.Key, row.Number);
    }
}
