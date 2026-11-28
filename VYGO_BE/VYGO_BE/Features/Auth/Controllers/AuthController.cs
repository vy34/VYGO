using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Auth.Security;

namespace VYGO.Api.Features.Auth.Controllers;

[ApiController]
[Route("api/v1/auth")]
[EnableRateLimiting("auth")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AuthController(IAuthService auth, IWebHostEnvironment environment) : ControllerBase
{
    private const string RefreshCookie = "vygo.refresh";

    [HttpPost("forgot-password")]
    [AllowAnonymous, ValidateCsrf]
    public Task<IActionResult> ForgotPassword(EmailRequest request, CancellationToken ct) =>
        SendEmail(request, false, ct);

    [HttpPost("resend-verification")]
    [AllowAnonymous, ValidateCsrf]
    public Task<IActionResult> ResendVerification(EmailRequest request, CancellationToken ct) =>
        SendEmail(request, true, ct);

    private async Task<IActionResult> SendEmail(EmailRequest request, bool verification, CancellationToken ct)
    {
        // Same response for unknown accounts and provider failures; never reveal account existence.
        try
        {
            await auth.SendAccountEmailAsync(request.Email, verification, ct);
        }
        catch (AuthException exception) when (exception.Code == "EMAIL_DELIVERY_UNAVAILABLE")
        {
            HttpContext
                .RequestServices.GetRequiredService<ILogger<AuthController>>()
                .LogWarning("Account email delivery unavailable; check AccountEmail configuration and provider.");
        }
        return Accepted(new { message = "ACCOUNT_EMAIL_REQUESTED" });
    }

    [HttpPost("verify-email")]
    [AllowAnonymous, ValidateCsrf]
    public Task<IActionResult> VerifyEmail(AccountTokenRequest request, CancellationToken ct) =>
        ExecuteCommandAsync(() => auth.ConfirmEmailAsync(request, ct));

    [HttpPost("verify-reset-code")]
    [AllowAnonymous, ValidateCsrf]
    public async Task<IActionResult> VerifyResetCode(AccountTokenRequest request, CancellationToken ct)
    {
        try
        {
            return Ok(await auth.VerifyPasswordResetCodeAsync(request, ct));
        }
        catch (AuthException exception)
        {
            var problem = new ProblemDetails { Status = exception.StatusCode, Title = exception.Code };
            problem.Extensions["errorCode"] = exception.Code;
            return StatusCode(exception.StatusCode, problem);
        }
    }

    [HttpPost("reset-password")]
    [AllowAnonymous, ValidateCsrf]
    public Task<IActionResult> ResetPassword(ResetPasswordRequest request, CancellationToken ct) =>
        ExecuteCommandAsync(() => auth.ResetPasswordAsync(request, ct));

    [HttpGet("sessions")]
    [Authorize]
    public async Task<IActionResult> Sessions(CancellationToken ct) =>
        Ok(
            await auth.SessionsAsync(
                Guid.Parse(User.FindFirst("sub")!.Value),
                Guid.Parse(User.FindFirst("sid")!.Value),
                ct
            )
        );

    [HttpDelete("sessions/{id:guid}")]
    [Authorize, ValidateCsrf]
    public Task<IActionResult> RevokeSession(Guid id, CancellationToken ct) =>
        ExecuteCommandAsync(() => auth.RevokeSessionsAsync(Guid.Parse(User.FindFirst("sub")!.Value), id, ct));

    [HttpDelete("sessions")]
    [Authorize, ValidateCsrf]
    public Task<IActionResult> RevokeAllSessions(CancellationToken ct) =>
        ExecuteCommandAsync(() => auth.RevokeSessionsAsync(Guid.Parse(User.FindFirst("sub")!.Value), null, ct));

    private async Task<IActionResult> ExecuteCommandAsync(Func<Task> action)
    {
        try
        {
            await action();
            return NoContent();
        }
        catch (AuthException exception)
        {
            var problem = new ProblemDetails { Status = exception.StatusCode, Title = exception.Code };
            problem.Extensions["errorCode"] = exception.Code;
            if (exception.Errors is not null)
                problem.Extensions["errors"] = exception.Errors;
            return StatusCode(exception.StatusCode, problem);
        }
    }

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
        if (!Guid.TryParse(User.FindFirst("sub")?.Value, out var userId))
            return Unauthorized();
        var user = await auth.GetUserAsync(userId);
        return user is null ? Unauthorized() : Ok(user);
    }

    private async Task<IActionResult> ExecuteAsync(
        Func<Task<AuthSessionResult>> action,
        int status = 200,
        bool clearOnFailure = false
    )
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
            if (clearOnFailure)
                Response.Cookies.Delete(RefreshCookie, CookieOptions());
            var problem = new ProblemDetails { Status = exception.StatusCode, Title = exception.Code };
            problem.Extensions["errorCode"] = exception.Code;
            if (exception.Errors is not null)
                problem.Extensions["errors"] = exception.Errors;
            problem.Extensions["traceId"] = HttpContext.TraceIdentifier;
            return StatusCode(exception.StatusCode, problem);
        }
    }

    private CookieOptions CookieOptions() =>
        new()
        {
            HttpOnly = true,
            Secure = !environment.IsDevelopment(),
            SameSite = SameSiteMode.Strict,
            Path = "/api/v1/auth",
            IsEssential = true,
        };
}
