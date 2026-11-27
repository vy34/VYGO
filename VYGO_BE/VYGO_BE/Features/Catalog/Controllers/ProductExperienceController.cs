using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Catalog.Contracts;

namespace VYGO.Api.Features.Catalog.Controllers;

[ApiController, Route("api/v1/products/{product:guid}")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class ProductExperienceController(IProductExperienceService experience) : ControllerBase
{
    private Guid Owner => Guid.Parse(User.FindFirst("sub")!.Value);

    [HttpGet("assets/{asset:guid}")]
    public Task<IActionResult> Asset(Guid product, Guid asset, CancellationToken ct) =>
        Run(async () =>
        {
            var file = await experience.AssetAsync(product, asset, null, ct);
            Response.Headers.XContentTypeOptions = "nosniff";
            if (file is null)
                return NotFound();
            return file.ContentType == "application/pdf"
                ? File(file.Bytes, file.ContentType, "product-document.pdf")
                : File(file.Bytes, file.ContentType, enableRangeProcessing: true);
        });

    [HttpGet("reviews")]
    public Task<IActionResult> Reviews(Guid product, [FromQuery] int page = 1, CancellationToken ct = default) =>
        Run(async () => Ok(await experience.ReviewsAsync(product, page, ct)));

    [HttpGet("review-eligibility"), Authorize(Roles = "Buyer")]
    public Task<IActionResult> Eligibility(Guid product, CancellationToken ct) =>
        Run(async () => Ok(await experience.EligibilityAsync(Owner, product, ct)));

    [HttpGet("review-permission"), Authorize(Roles = "Seller")]
    public Task<IActionResult> Permission(Guid product, CancellationToken ct) =>
        Run(async () => Ok(await experience.CanReplyAsync(Owner, product, ct)));

    [HttpPost("reviews"), Authorize(Roles = "Buyer")]
    public Task<IActionResult> Review(Guid product, SaveProductReview request, CancellationToken ct) =>
        Run(async () => Ok(await experience.ReviewAsync(Owner, product, request, ct)));

    [HttpPost("reviews/{review:guid}/reply"), Authorize(Roles = "Seller")]
    public Task<IActionResult> Reply(Guid product, Guid review, ProductReviewReply request, CancellationToken ct) =>
        Run(async () => Ok(await experience.ReplyAsync(Owner, product, review, request, ct)));

    [HttpPost("review-images"), Authorize(Roles = "Buyer"), RequestSizeLimit(6 * 1024 * 1024)]
    public Task<IActionResult> UploadReview(Guid product, IFormFile file, CancellationToken ct) =>
        Run(async () =>
        {
            if (file.Length is <= 0 or > 5 * 1024 * 1024)
                throw new CatalogException("PRODUCT_ASSET_INVALID");
            using var buffer = new MemoryStream();
            await file.CopyToAsync(buffer, ct);
            return Ok(await experience.UploadAsync(Owner, buffer.ToArray(), "image", product, ct));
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
                    Extensions = { ["errorCode"] = e.Code },
                }
            );
        }
    }
}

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
