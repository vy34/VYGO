using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Catalog.Contracts;

namespace VYGO.Api.Features.Catalog.Controllers;

[ApiController, Route("api/v1/seller/products"), Authorize(Roles = UserRoles.Seller)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class SellerProductsController(ICatalogService catalog) : ControllerBase
{
    private Guid Owner => Guid.Parse(User.FindFirst("sub")!.Value);

    [HttpGet]
    public Task<IActionResult> List(
        [FromQuery] OwnProductFilters filters,
        [FromQuery] int page = 1,
        [FromQuery] string? status = null,
        CancellationToken ct = default
    ) => Run(async () => Ok(await catalog.OwnAsync(Owner, page, status, ct, filters)));

    [HttpPost]
    public Task<IActionResult> Create(SaveProductRequest request, CancellationToken ct) =>
        Run(async () =>
        {
            var result = await catalog.SaveAsync(Owner, null, request, ct);
            return Created($"/api/v1/products/{result.Product.Id}", result);
        });

    [HttpPut("{id:guid}")]
    public Task<IActionResult> Save(Guid id, SaveProductRequest request, CancellationToken ct) =>
        Run(async () => Ok(await catalog.SaveAsync(Owner, id, request, ct)));

    [HttpPost("{id:guid}/publication")]
    public Task<IActionResult> Publication(Guid id, ProductPublicationRequest request, CancellationToken ct) =>
        Run(async () => Ok(await catalog.PublishAsync(Owner, id, request, ct)));

    [HttpPost("import-onboarding")]
    public Task<IActionResult> Import(CancellationToken ct) =>
        Run(async () => Ok(await catalog.ImportAsync(Owner, ct)));

    [
        HttpPost("images"),
        RequestSizeLimit(6 * 1024 * 1024),
        RequestFormLimits(MultipartBodyLengthLimit = 6 * 1024 * 1024)
    ]
    public Task<IActionResult> Upload(IFormFile file, CancellationToken ct) =>
        Run(async () =>
        {
            if (file.Length is <= 0 or > 5 * 1024 * 1024)
                throw new CatalogException("PRODUCT_IMAGE_INVALID");
            using var buffer = new MemoryStream();
            await file.CopyToAsync(buffer, ct);
            return Ok(await catalog.UploadImageAsync(Owner, buffer.ToArray(), ct));
        });

    [HttpGet("images/{id:guid}")]
    public Task<IActionResult> Image(Guid id, CancellationToken ct) =>
        Run(async () =>
        {
            Response.Headers.XContentTypeOptions = "nosniff";
            return await catalog.ImageAsync(id, false, Owner, ct) is { } image
                ? File(image.Bytes, "image/jpeg")
                : NotFound();
        });

    private async Task<IActionResult> Run(Func<Task<IActionResult>> action)
    {
        try
        {
            return await action();
        }
        catch (CatalogException e)
        {
            return StatusCode(
                e.Status,
                new ProblemDetails
                {
                    Title = e.Code,
                    Status = e.Status,
                    Extensions = { ["errorCode"] = e.Code, ["traceId"] = HttpContext.TraceIdentifier },
                }
            );
        }
    }
}
