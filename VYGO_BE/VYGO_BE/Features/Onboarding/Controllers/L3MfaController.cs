using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using VYGO.Api.Features.Auth.Security;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Services;

namespace VYGO.Api.Features.Onboarding.Controllers;

[ApiController, Authorize(Roles = "Admin"), Route("api/v1/auth/l3-mfa"), EnableRateLimiting("auth")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class L3MfaController(L3SecurityService security) : ControllerBase
{
    private Guid Actor => Guid.Parse(User.FindFirst("sub")!.Value);
    private Guid Session => Guid.Parse(User.FindFirst("sid")!.Value);

    private async Task<IActionResult> Run<T>(Func<Task<T>> operation)
    {
        try
        {
            return Ok(await operation());
        }
        catch (OnboardingException ex)
        {
            return StatusCode(
                ex.Status,
                new ProblemDetails
                {
                    Status = ex.Status,
                    Title = ex.Code,
                    Extensions = { ["errorCode"] = ex.Code, ["traceId"] = HttpContext.TraceIdentifier },
                }
            );
        }
    }

    [HttpGet]
    public Task<IActionResult> Status(CancellationToken ct) => Run(() => security.StatusAsync(Actor, Session, ct));

    [HttpPost("setup"), ValidateCsrf]
    public Task<IActionResult> Setup(L3MfaRequest request, CancellationToken ct) =>
        Run(() => security.SetupAsync(Actor, Session, request, ct));

    [HttpPost("enable"), ValidateCsrf]
    public Task<IActionResult> Enable(L3MfaRequest request, CancellationToken ct) =>
        Run(() => security.VerifyAsync(Actor, Session, request, true, false, ct));

    [HttpPost("verify"), ValidateCsrf]
    public Task<IActionResult> Verify(L3MfaRequest request, CancellationToken ct) =>
        Run(() => security.VerifyAsync(Actor, Session, request, false, false, ct));

    [HttpPost("recovery-codes"), ValidateCsrf]
    public Task<IActionResult> RecoveryCodes(L3MfaRequest request, CancellationToken ct) =>
        Run(() => security.VerifyAsync(Actor, Session, request, false, true, ct));

    [HttpPost("rotate"), ValidateCsrf]
    public Task<IActionResult> Rotate(L3MfaRequest request, CancellationToken ct) =>
        Run(() => security.RotateAsync(Actor, Session, request, ct));
}
