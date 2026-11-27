using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Suppliers.Contracts;

namespace VYGO.Api.Features.Suppliers.Controllers;

[ApiController]
[Route("api/v1/seller/profile")]
[Authorize(Roles = UserRoles.Seller)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class SellerProfileController(ISupplierService suppliers) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        if (!Guid.TryParse(User.FindFirst("sub")?.Value, out var ownerId))
            return Unauthorized();
        var profile = await suppliers.GetOwnAsync(ownerId, cancellationToken);
        return profile is null ? NotFound() : Ok(profile);
    }

    [HttpPost]
    public Task<IActionResult> Create(SaveSellerProfileRequest request, CancellationToken cancellationToken) =>
        Save(request, true, cancellationToken);

    [HttpPut]
    public Task<IActionResult> Update(SaveSellerProfileRequest request, CancellationToken cancellationToken) =>
        Save(request, false, cancellationToken);

    private async Task<IActionResult> Save(
        SaveSellerProfileRequest request,
        bool create,
        CancellationToken cancellationToken
    )
    {
        if (!Guid.TryParse(User.FindFirst("sub")?.Value, out var ownerId))
            return Unauthorized();
        try
        {
            var result = await suppliers.SaveAsync(ownerId, request, create, cancellationToken);
            return create ? Created($"/api/v1/suppliers/{result.Profile.Id}", result) : Ok(result);
        }
        catch (SupplierException exception)
        {
            var problem = new ProblemDetails { Status = exception.StatusCode, Title = exception.Code };
            problem.Extensions["errorCode"] = exception.Code;
            problem.Extensions["traceId"] = HttpContext.TraceIdentifier;
            return StatusCode(exception.StatusCode, problem);
        }
    }
}
