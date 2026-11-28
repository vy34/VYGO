using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;

namespace VYGO.Api.Features.Trade.Controllers;

// Keep old bookmarks/API calls explicit; no provider or draft service remains active.
[ApiController, Authorize(Roles = UserRoles.Buyer + "," + UserRoles.Seller)]
[Route("api/v1/sales/documents/{id:guid}/e-invoice")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class EInvoicesController : ControllerBase
{
    private ObjectResult Gone() =>
        StatusCode(
            410,
            new ProblemDetails
            {
                Title = "INVOICE_WORKFLOW_RETIRED",
                Status = 410,
                Extensions = { ["errorCode"] = "INVOICE_WORKFLOW_RETIRED" },
            }
        );

    [HttpGet]
    public IActionResult Get(Guid id) => Gone();

    [HttpPut]
    public IActionResult Save(Guid id) => Gone();

    [HttpPut("profile")]
    public IActionResult Profile(Guid id) => Gone();
}
