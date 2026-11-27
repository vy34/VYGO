using VYGO.Api.Features.Trade.Models;

namespace VYGO.Api.Features.Trade.Services;

public sealed partial class SalesService
{
    private static string ReturnTreatment(SalesDocument d) =>
        d.Events.Where(e => e.Action == "ReturnTreatment").OrderByDescending(e => e.CreatedAt).FirstOrDefault()?.Message
        ?? "Refund";
}
