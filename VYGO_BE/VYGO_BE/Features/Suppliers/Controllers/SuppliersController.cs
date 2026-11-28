using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Suppliers.Contracts;

namespace VYGO.Api.Features.Suppliers.Controllers;

[ApiController]
[Route("api/v1/suppliers")]
public sealed class SuppliersController(ISupplierService suppliers, ISupplierTranslationService translations)
    : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Search([FromQuery] SupplierQuery query, CancellationToken cancellationToken)
    {
        try
        {
            return Ok(await suppliers.SearchAsync(query, cancellationToken));
        }
        catch (SupplierException exception)
        {
            var problem = new ProblemDetails { Status = exception.StatusCode, Title = exception.Code };
            problem.Extensions["errorCode"] = exception.Code;
            problem.Extensions["traceId"] = HttpContext.TraceIdentifier;
            return StatusCode(exception.StatusCode, problem);
        }
    }

    [HttpGet("filters")]
    public async Task<SupplierFilterOptions> Filters(CancellationToken cancellationToken) =>
        await suppliers.FiltersAsync(cancellationToken);

    [HttpGet("{id:guid}")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Detail(Guid id, CancellationToken cancellationToken)
    {
        var profile = await suppliers.GetAsync(id, cancellationToken);
        return profile is null ? NotFound() : Ok(profile);
    }

    [HttpGet("{id:guid}/trust-report")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> TrustReport(Guid id, CancellationToken cancellationToken)
    {
        var report = await suppliers.TrustReportAsync(id, cancellationToken);
        return report is null ? NotFound() : Ok(report);
    }

    [HttpGet("{id:guid}/video")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Video(Guid id, CancellationToken cancellationToken)
    {
        var file = await suppliers.VideoAsync(id, cancellationToken);
        Response.Headers.XContentTypeOptions = "nosniff";
        return file is null ? NotFound() : File(file.Bytes, file.ContentType, enableRangeProcessing: true);
    }

    [HttpGet("{id:guid}/reports/{asset:guid}")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Report(Guid id, Guid asset, CancellationToken cancellationToken)
    {
        var file = await suppliers.ReportAsync(id, asset, cancellationToken);
        Response.Headers.XContentTypeOptions = "nosniff";
        if (file is null)
            return NotFound();
        return file.ContentType == "application/pdf"
            ? File(file.Bytes, file.ContentType, "laboratory-report.pdf")
            : File(file.Bytes, file.ContentType, enableRangeProcessing: true);
    }

    [HttpGet("{id:guid}/translation")]
    [Microsoft.AspNetCore.RateLimiting.EnableRateLimiting("translation")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Translation(Guid id, CancellationToken cancellationToken)
    {
        var profile = await suppliers.GetAsync(id, cancellationToken);
        if (profile is null)
            return NotFound();
        try
        {
            return Ok(await translations.TranslateAsync(profile, cancellationToken));
        }
        catch (SupplierException exception)
        {
            return StatusCode(
                exception.StatusCode,
                new ProblemDetails
                {
                    Status = exception.StatusCode,
                    Title = exception.Code,
                    Extensions = { ["errorCode"] = exception.Code },
                }
            );
        }
    }
}
