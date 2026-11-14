using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using VYGO.Api.Authentication;
using VYGO.Application.Auth;

namespace VYGO.Api.Controllers;

[ApiController]
[Route("api/v1/auth")]
[EnableRateLimiting("auth")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AuthController(IAuthService auth, IWebHostEnvironment environment) : ControllerBase
{
    private const string RefreshCookie = "vygo.refresh";

    [HttpGet("csrf")]
    [AllowAnonymous]
    public IActionResult Csrf([FromServices] IAntiforgery antiforgery)
    {
        var tokens = antiforgery.GetAndStoreTokens(HttpContext);
        return Ok(new { token = tokens.RequestToken });
    }

    [HttpPost("register")]
    [AllowAnonymous, ValidateCsrf]
    public Task<IActionResult> Register(RegisterRequest request, CancellationToken cancellationToken) =>
        ExecuteAsync(() => auth.RegisterAsync(request, cancellationToken), 201);

    [HttpPost("login")]
    [AllowAnonymous, ValidateCsrf]
    public Task<IActionResult> Login(LoginRequest request, CancellationToken cancellationToken) =>
        ExecuteAsync(() => auth.LoginAsync(request, cancellationToken));

    [HttpPost("refresh")]
    [AllowAnonymous, ValidateCsrf]
    public Task<IActionResult> Refresh(CancellationToken cancellationToken) =>
        ExecuteAsync(() => auth.RefreshAsync(Request.Cookies[RefreshCookie], cancellationToken), clearOnFailure: true);

    [HttpPost("logout")]
    [AllowAnonymous, ValidateCsrf]
    public async Task<IActionResult> Logout(CancellationToken cancellationToken)
    {
        await auth.LogoutAsync(Request.Cookies[RefreshCookie], cancellationToken);
        Response.Cookies.Delete(RefreshCookie, CookieOptions());
        return NoContent();
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<IActionResult> Me()
    {
        if (!Guid.TryParse(User.FindFirst("sub")?.Value, out var userId)) return Unauthorized();
        var user = await auth.GetUserAsync(userId);
        return user is null ? Unauthorized() : Ok(user);
    }

    private async Task<IActionResult> ExecuteAsync(Func<Task<AuthSessionResult>> action, int status = 200, bool clearOnFailure = false)
    {
        try
        {
            var session = await action();
            var options = CookieOptions();
            options.Expires = session.RefreshExpiresAt;
            Response.Cookies.Append(RefreshCookie, session.RefreshToken, options);
            return StatusCode(status, session.Response);
        }
        catch (AuthException exception)
        {
            if (clearOnFailure) Response.Cookies.Delete(RefreshCookie, CookieOptions());
            var problem = new ProblemDetails { Status = exception.StatusCode, Title = exception.Code };
            problem.Extensions["errorCode"] = exception.Code;
            if (exception.Errors is not null) problem.Extensions["errors"] = exception.Errors;
            problem.Extensions["traceId"] = HttpContext.TraceIdentifier;
            return StatusCode(exception.StatusCode, problem);
        }
    }

    private CookieOptions CookieOptions() => new()
    {
        HttpOnly = true, Secure = !environment.IsDevelopment(),
        SameSite = SameSiteMode.Strict, Path = "/api/v1/auth", IsEssential = true
    };
}
