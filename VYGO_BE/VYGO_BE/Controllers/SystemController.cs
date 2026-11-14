using Microsoft.AspNetCore.Mvc;
using VYGO.Application.System;

namespace VYGO.Api.Controllers;

[ApiController]
[Route("api/v1/system")]
public sealed class SystemController : ControllerBase
{
    [HttpGet("info")]
    public ActionResult<SystemInfoResponse> GetInfo() => new SystemInfoResponse("VYGO", "0.1.0");
}
