using Microsoft.AspNetCore.Identity;

namespace VYGO.Infrastructure.Identity;

public sealed class ApplicationUser : IdentityUser<Guid>
{
    public string DisplayName { get; set; } = string.Empty;
    public string? CompanyName { get; set; }
    public string? PasswordResetCodeHash { get; set; }
    public DateTimeOffset? PasswordResetCodeExpiresAt { get; set; }
    public int PasswordResetCodeAttempts { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
