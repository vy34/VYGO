using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Catalog.Contracts;

namespace VYGO.Api.Features.Catalog.Controllers;

[ApiController, Route("api/v1/seller/product-assets"), Authorize(Roles = "Seller")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class ProductAssetsController(IProductExperienceService experience) : ControllerBase
{
    private Guid Owner => Guid.Parse(User.FindFirst("sub")!.Value);

    [HttpPost, RequestSizeLimit(27 * 1024 * 1024), RequestFormLimits(MultipartBodyLengthLimit = 27 * 1024 * 1024)]
    public async Task<IActionResult> Upload(IFormFile file, [FromForm] string kind, CancellationToken ct)
    {
        try
        {
            if (file.Length is <= 0 or > 25 * 1024 * 1024)
                throw new CatalogException("PRODUCT_ASSET_INVALID");
            using var buffer = new MemoryStream();
            await file.CopyToAsync(buffer, ct);
            return Ok(await experience.UploadAsync(Owner, buffer.ToArray(), kind, null, ct));
        }
        catch (CatalogException e)
        {
            return StatusCode(
                e.Status,
                new ProblemDetails
                {
                    Title = e.Code,
                    Status = e.Status,
                    Extensions = { ["errorCode"] = e.Code },
                }
            );
        }
    }

    [HttpGet("{asset:guid}")]
    public async Task<IActionResult> Preview(Guid asset, CancellationToken ct)
    {
        var file = await experience.AssetAsync(Guid.Empty, asset, Owner, ct);
        Response.Headers.XContentTypeOptions = "nosniff";
        if (file is null)
            return NotFound();
        return file.ContentType == "application/pdf"
            ? File(file.Bytes, file.ContentType, "product-document.pdf")
            : File(file.Bytes, file.ContentType, enableRangeProcessing: true);
    }
}
