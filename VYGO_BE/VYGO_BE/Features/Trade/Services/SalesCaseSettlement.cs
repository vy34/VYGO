using System.Text.Json;
using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private sealed record CaseSettlement(Guid CaseId, decimal PriceReduction, bool AcceptRejectedGoods);

    private static CaseSettlement CaseProposal(SalesDocument order, Guid caseId) =>
        order
            .Events.Where(e => e.Action == "CaseSettlementProposed")
            .OrderByDescending(e => e.CreatedAt)
            .Select(e => JsonSerializer.Deserialize<CaseSettlement>(e.Message)!)
            .FirstOrDefault(e => e.CaseId == caseId)
        ?? new(caseId, 0, false);

    private static decimal AgreedPriceReduction(SalesDocument order) =>
        order
            .Events.Where(e => e.Action == "CaseSettlementAccepted")
            .Select(e => JsonSerializer.Deserialize<CaseSettlement>(e.Message)!)
            .Sum(e => e.PriceReduction);

    private static bool RejectedGoodsAccepted(SalesDocument order, Guid receiptLineId) =>
        order.Events.Any(e => e.Action == "CaseQualityAccepted" && e.Message == receiptLineId.ToString());
}
