using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VYGO.Api.Features.Auth.Models;

namespace VYGO.Api.Features.Workspace.Controllers;

[ApiController]
[Route("api/v1/workspaces")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class WorkspacesController : ControllerBase
{
    [HttpGet("buyer")]
    [Authorize(Roles = UserRoles.Buyer)]
    public IActionResult Buyer() => Ok(new { role = UserRoles.Buyer });

    [HttpGet("seller")]
    [Authorize(Roles = UserRoles.Seller)]
    public IActionResult Seller() => Ok(new { role = UserRoles.Seller });

    [HttpGet("admin")]
    [Authorize(Roles = UserRoles.Admin)]
    public IActionResult Admin() => Ok(new { role = UserRoles.Admin });
}
