using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Onboarding.Contracts;

namespace VYGO.Api.Features.Onboarding.Controllers;

[ApiController, Authorize(Roles = UserRoles.Admin)]
[Route("api/v1/admin/verification-sources")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class VerificationSourcesController(IVerificationSourceService sources) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct) => Ok(await sources.ListAsync(ct));

    [HttpPut("{host}")]
    public async Task<IActionResult> Save(string host, SaveVerificationSourceRequest request, CancellationToken ct)
    {
        try
        {
            return Ok(await sources.SaveAsync(Guid.Parse(User.FindFirst("sub")!.Value), host, request, ct));
        }
        catch (OnboardingException ex)
        {
            var problem = new ProblemDetails { Title = ex.Code, Status = ex.Status };
            problem.Extensions["errorCode"] = ex.Code;
            return StatusCode(ex.Status, problem);
        }
    }
}
