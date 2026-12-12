using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Onboarding.Contracts;

namespace VYGO.Api.Features.Onboarding.Controllers;

[ApiController, Authorize]
[Route("api/v1/onboarding")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class OnboardingController(
    IOnboardingService onboarding,
    IBusinessDocumentVerifier documents,
    ICertificateVerificationService certificates
) : ControllerBase
{
    private Guid Owner => Guid.Parse(User.FindFirst("sub")!.Value);

    private async Task<IActionResult> Run<T>(Func<Task<T>> action)
    {
        try
        {
            return Ok(await action());
        }
        catch (OnboardingException ex)
        {
            var problem = new ProblemDetails { Title = ex.Code, Status = ex.Status };
            problem.Extensions["errorCode"] = ex.Code;
            problem.Extensions["traceId"] = HttpContext.TraceIdentifier;
            return StatusCode(ex.Status, problem);
        }
    }

    [HttpGet]
    public Task<IActionResult> Get(CancellationToken ct) => Run(() => onboarding.GetAsync(Owner, ct));

    [HttpPut("{role}")]
    [RequestSizeLimit(512_000)]
    public Task<IActionResult> Save(string role, SaveOnboardingRequest request, CancellationToken ct) =>
        !User.IsInRole(role) || role is not (UserRoles.Buyer or UserRoles.Seller)
            ? Task.FromResult<IActionResult>(Forbid())
            : Run(() => onboarding.SaveAsync(Owner, role, request, ct));

    [HttpPost("{role}/complete")]
    [RequestSizeLimit(512_000)]
    public Task<IActionResult> Complete(string role, SaveOnboardingRequest request, CancellationToken ct) =>
        !User.IsInRole(role) || role is not (UserRoles.Buyer or UserRoles.Seller)
            ? Task.FromResult<IActionResult>(Forbid())
            : Run(() => onboarding.CompleteAsync(Owner, role, request, ct));

    [HttpPost("files")]
    [Authorize(Roles = UserRoles.Seller + "," + UserRoles.Admin)]
    [RequestSizeLimit(16 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 16 * 1024 * 1024)]
    public Task<IActionResult> Upload(IFormFile file, CancellationToken ct) =>
        Run(async () =>
        {
            if (file.Length is <= 0 or > 15 * 1024 * 1024)
                throw new OnboardingException("FILE_INVALID");
            using var buffer = new MemoryStream();
            await file.CopyToAsync(buffer, ct);
            return await onboarding.UploadAsync(Owner, file.FileName, file.ContentType, buffer.ToArray(), ct);
        });

    [HttpGet("files/{id:guid}")]
    [Authorize(Roles = UserRoles.Seller + "," + UserRoles.Admin)]
    public async Task<IActionResult> FileContent(Guid id, CancellationToken ct)
    {
        try
        {
            var file = await onboarding.FileAsync(Owner, User.IsInRole(UserRoles.Admin), id, ct);
            Response.Headers.XContentTypeOptions = "nosniff";
            Response.Headers.ContentSecurityPolicy = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
            return File(file.Bytes, file.ContentType, file.Name);
        }
        catch (OnboardingException ex)
        {
            return NotFound(new { errorCode = ex.Code });
        }
    }

    [HttpPost("files/{id:guid}/business-check")]
    [Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> CheckBusinessDocument(
        Guid id,
        CancellationToken ct,
        [FromBody(EmptyBodyBehavior = Microsoft.AspNetCore.Mvc.ModelBinding.EmptyBodyBehavior.Allow)]
            BusinessIdentity? identity = null,
        [FromQuery] bool rescan = false,
        [FromQuery] bool extractOnly = false
    ) => Run(() => documents.CheckAsync(Owner, id, ct, identity, rescan, extractOnly));

    [HttpGet("files/{id:guid}/business-check/progress")]
    [Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> BusinessDocumentProgress(Guid id, CancellationToken ct) =>
        Run(() => documents.ProgressAsync(Owner, id, ct));

    [HttpPost("files/{id:guid}/certificate-ocr")]
    [Authorize(Roles = UserRoles.Seller + "," + UserRoles.Admin)]
    public Task<IActionResult> CertificateOcr(Guid id, CancellationToken ct) =>
        Run(() => certificates.ReadAsync(Owner, User.IsInRole(UserRoles.Admin), id, ct));

    [HttpGet("certificate-sources")]
    [Authorize(Roles = UserRoles.Seller + "," + UserRoles.Admin)]
    public IActionResult CertificateSource([FromQuery] string name) =>
        Ok(VYGO.Api.Features.Onboarding.Services.CertificateVerificationPolicy.Source(name));

    [HttpPost("admin/verification/{id:guid}/certificates")]
    [Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> ReviewCertificate(Guid id, CertificateReviewRequest request, CancellationToken ct) =>
        Run(() => certificates.ReviewAsync(Owner, id, request, ct));

    [HttpGet("verification")]
    [Authorize(Roles = UserRoles.Seller)]
    public Task<IActionResult> Cases(CancellationToken ct) => Run(() => onboarding.CasesAsync(Owner, ct));

    [HttpGet("admin/verification")]
    [Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Queue(CancellationToken ct) => Run(() => onboarding.CasesAsync(null, ct));

    [HttpPost("admin/verification/{id:guid}/decisions")]
    [Authorize(Roles = UserRoles.Admin)]
    public Task<IActionResult> Review(Guid id, ReviewRequest request, CancellationToken ct) =>
        Run(() => onboarding.ReviewAsync(Owner, id, request, ct));
}
