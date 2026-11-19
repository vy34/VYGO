using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.SystemHealth.Contracts;

namespace VYGO.Api.Features.SystemHealth.Controllers;

[ApiController]
[Route("api/v1/system")]
public sealed class SystemController : ControllerBase
{
    [HttpGet("info")]
    public ActionResult<SystemInfoResponse> GetInfo() => new SystemInfoResponse("VYGO", "0.1.0");
}
