using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Auth.Contracts;

public sealed class RegisterRequest
{
    [Required(ErrorMessage = "NAME_REQUIRED")]
    [StringLength(200, MinimumLength = 2, ErrorMessage = "NAME_LENGTH")]
    public string DisplayName { get; init; } = string.Empty;

    [Required(ErrorMessage = "COMPANY_NAME_REQUIRED")]
    [StringLength(200, MinimumLength = 2, ErrorMessage = "COMPANY_NAME_LENGTH")]
    public string CompanyName { get; init; } = string.Empty;

    [Required(ErrorMessage = "EMAIL_REQUIRED")]
    [EmailAddress(ErrorMessage = "EMAIL_INVALID")]
    [StringLength(254, ErrorMessage = "EMAIL_INVALID")]
    public string Email { get; init; } = string.Empty;

    [Required(ErrorMessage = "PASSWORD_REQUIRED")]
    [StringLength(128, MinimumLength = 10, ErrorMessage = "PASSWORD_LENGTH")]
    public string Password { get; init; } = string.Empty;

    [Required(ErrorMessage = "ROLE_INVALID")]
    [RegularExpression("^(Buyer|Seller)$", ErrorMessage = "ROLE_INVALID")]
    public string Role { get; init; } = "Buyer";
}

public sealed class LoginRequest
{
    [Required(ErrorMessage = "EMAIL_REQUIRED")]
    [EmailAddress(ErrorMessage = "EMAIL_INVALID")]
    [StringLength(254, ErrorMessage = "EMAIL_INVALID")]
    public string Email { get; init; } = string.Empty;

    [Required(ErrorMessage = "PASSWORD_REQUIRED")]
    [StringLength(128, ErrorMessage = "PASSWORD_LENGTH")]
    public string Password { get; init; } = string.Empty;
}

public sealed record AuthUserResponse(
    Guid Id,
    string DisplayName,
    string Email,
    IReadOnlyList<string> Roles,
    string? CompanyName = null,
    bool EmailConfirmed = false,
    bool EmailVerificationRequired = false
);

public sealed class EmailRequest
{
    [Required, EmailAddress, StringLength(254)]
    public string Email { get; init; } = string.Empty;
}

public sealed class AccountTokenRequest
{
    [Required, EmailAddress, StringLength(254)]
    public string Email { get; init; } = string.Empty;

    [Required, StringLength(4096)]
    public string Token { get; init; } = string.Empty;
}

public sealed class ResetPasswordRequest
{
    [Required, EmailAddress, StringLength(254)]
    public string Email { get; init; } = string.Empty;

    [Required, StringLength(4096)]
    public string Token { get; init; } = string.Empty;

    [Required, StringLength(128, MinimumLength = 10, ErrorMessage = "PASSWORD_LENGTH")]
    public string Password { get; init; } = string.Empty;
}

public sealed record SessionResponse(Guid Id, DateTimeOffset CreatedAt, DateTimeOffset ExpiresAt, bool IsCurrent);

public sealed record PasswordResetCodeResponse(string Token, DateTimeOffset ExpiresAt);

public interface IAccountEmailSender
{
    Task SendAsync(string email, string token, bool verification, CancellationToken ct);
}

public sealed record AuthResponse(string AccessToken, DateTimeOffset ExpiresAt, AuthUserResponse User);

public sealed record AuthSessionResult(AuthResponse Response, string RefreshToken, DateTimeOffset RefreshExpiresAt);

public sealed class AuthException(string code, int statusCode, IReadOnlyDictionary<string, string[]>? errors = null)
    : Exception(code)
{
    public string Code { get; } = code;
    public int StatusCode { get; } = statusCode;
    public IReadOnlyDictionary<string, string[]>? Errors { get; } = errors;
}

public interface IAuthService
{
    Task SendAccountEmailAsync(string email, bool verification, CancellationToken ct);
    Task ConfirmEmailAsync(AccountTokenRequest request, CancellationToken ct);
    Task<PasswordResetCodeResponse> VerifyPasswordResetCodeAsync(AccountTokenRequest request, CancellationToken ct);
    Task ResetPasswordAsync(ResetPasswordRequest request, CancellationToken ct);
    Task<IReadOnlyList<SessionResponse>> SessionsAsync(Guid userId, Guid currentSession, CancellationToken ct);
    Task RevokeSessionsAsync(Guid userId, Guid? sessionId, CancellationToken ct);
    Task<AuthSessionResult> RegisterAsync(RegisterRequest request, CancellationToken cancellationToken);
    Task<AuthSessionResult> LoginAsync(LoginRequest request, CancellationToken cancellationToken);
    Task<AuthSessionResult> RefreshAsync(string? refreshToken, CancellationToken cancellationToken);
    Task LogoutAsync(string? refreshToken, CancellationToken cancellationToken);
    Task<AuthUserResponse?> GetUserAsync(Guid userId);
}
