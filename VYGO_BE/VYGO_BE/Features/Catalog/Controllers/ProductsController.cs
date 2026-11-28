using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Catalog.Contracts;

namespace VYGO.Api.Features.Catalog.Controllers;

[ApiController, Route("api/v1/products")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class ProductsController(ICatalogService catalog) : ControllerBase
{
    [HttpGet]
    public Task<IActionResult> Search([FromQuery] ProductQuery query, CancellationToken ct) =>
        Run(async () => Ok(await catalog.SearchAsync(query, ct)));

    [HttpGet("{id:guid}")]
    public Task<IActionResult> Detail(Guid id, CancellationToken ct) =>
        Run(async () => await catalog.GetAsync(id, ct) is { } product ? Ok(product) : NotFound());

    [HttpGet("{id:guid}/image")]
    public Task<IActionResult> Image(Guid id, CancellationToken ct) =>
        Run(async () =>
        {
            Response.Headers.XContentTypeOptions = "nosniff";
            return await catalog.ImageAsync(id, true, null, ct) is { } image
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
