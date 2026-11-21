using Microsoft.AspNetCore.Identity;

namespace VYGO.Api.Features.Auth.Models;

public sealed class ApplicationUser : IdentityUser<Guid>
{
    public string DisplayName { get; set; } = string.Empty;
    public string? CompanyName { get; set; }
    public bool BusinessSuspended { get; set; }
    public int? SellerStatusBeforeSuspension { get; set; }
    public string? PasswordResetCodeHash { get; set; }
    public DateTimeOffset? PasswordResetCodeExpiresAt { get; set; }
    public int PasswordResetCodeAttempts { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
