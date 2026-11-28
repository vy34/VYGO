using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Auth.Models;

namespace VYGO.Api.Features.Auth.Services;

public sealed class TokenIssuer(JwtSettings settings, TimeProvider clock)
{
    public AuthResponse Issue(AuthUserResponse user, AuthSession session)
    {
        var now = clock.GetUtcNow();
        var expiresAt = new[] { now.AddMinutes(settings.AccessTokenMinutes), session.ExpiresAt }.Min();
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString()),
            new("sid", session.Id.ToString()),
        };
        claims.AddRange(user.Roles.Select(role => new Claim("role", role)));
        var jwt = new JwtSecurityToken(
            settings.Issuer,
            settings.Audience,
            claims,
            now.UtcDateTime,
            expiresAt.UtcDateTime,
            new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(settings.SigningKey)),
                SecurityAlgorithms.HmacSha256
            )
        );
        return new AuthResponse(new JwtSecurityTokenHandler().WriteToken(jwt), expiresAt, user);
    }

    public (RefreshToken Entity, string Value) CreateRefreshToken(AuthSession session)
    {
        var id = Guid.NewGuid();
        var value = $"{id:N}.{Convert.ToBase64String(RandomNumberGenerator.GetBytes(64))}";
        return (
            new RefreshToken
            {
                Id = id,
                SessionId = session.Id,
                Session = session,
                TokenHash = Hash(value),
                CreatedAt = clock.GetUtcNow(),
                ExpiresAt = session.ExpiresAt,
            },
            value
        );
    }

    public static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    public static bool Matches(string value, string hash) =>
        CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(Hash(value)), Encoding.ASCII.GetBytes(hash));
}
