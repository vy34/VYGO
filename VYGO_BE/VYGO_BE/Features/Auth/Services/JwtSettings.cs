namespace VYGO.Api.Features.Auth.Services;

public sealed class JwtSettings
{
    public string Issuer { get; set; } = "VYGO.Api";
    public string Audience { get; set; } = "VYGO.Web";
    public string SigningKey { get; set; } = string.Empty;
    public int AccessTokenMinutes { get; set; } = 15;
    public int RefreshTokenDays { get; set; } = 30;
}
