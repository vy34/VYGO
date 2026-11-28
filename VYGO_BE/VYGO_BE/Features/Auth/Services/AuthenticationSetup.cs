using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.IdentityModel.Tokens;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Auth.Services;

public static class AuthenticationSetup
{
    public static IServiceCollection AddSessionAuthentication(
        this IServiceCollection services,
        IConfiguration configuration,
        IHostEnvironment environment
    )
    {
        var settings = configuration.GetSection("Jwt").Get<JwtSettings>() ?? new JwtSettings();
        if (string.IsNullOrWhiteSpace(settings.SigningKey) && environment.IsDevelopment())
            settings.SigningKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));
        if (
            Encoding.UTF8.GetByteCount(settings.SigningKey) < 32
            || settings.AccessTokenMinutes is < 1 or > 60
            || settings.RefreshTokenDays is < 1 or > 30
        )
            throw new InvalidOperationException(
                "Configure Jwt:SigningKey (at least 32 bytes), AccessTokenMinutes (1-60), RefreshTokenDays (1-30)."
            );

        services.AddSingleton(settings);
        services.AddSingleton(TimeProvider.System);
        services.AddScoped<TokenIssuer>();
        services.AddScoped<IAuthService, AuthService>();
        services.AddHttpClient<IAccountEmailSender, AccountEmailSender>(client =>
            client.Timeout = TimeSpan.FromSeconds(15)
        );
        services.Configure<Microsoft.AspNetCore.Identity.DataProtectionTokenProviderOptions>(options =>
            options.TokenLifespan = TimeSpan.FromHours(1)
        );
        services
            .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(options =>
            {
                options.MapInboundClaims = false;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidateIssuer = true,
                    ValidIssuer = settings.Issuer,
                    ValidateAudience = true,
                    ValidAudience = settings.Audience,
                    ValidateLifetime = true,
                    ValidateIssuerSigningKey = true,
                    IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(settings.SigningKey)),
                    ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
                    ClockSkew = TimeSpan.FromSeconds(15),
                    NameClaimType = "email",
                    RoleClaimType = "role",
                };
                options.Events = new JwtBearerEvents
                {
                    OnMessageReceived = context =>
                    {
                        // Browsers send bearer tokens in the query string for WebSocket/SSE only.
                        if (
                            (
                                context.Request.Path == "/api/v1/chat/hub"
                                || context.Request.Path == "/api/v1/banking/hub"
                            ) && context.Request.Query.TryGetValue("access_token", out var token)
                        )
                            context.Token = token;
                        return Task.CompletedTask;
                    },
                    OnTokenValidated = async context =>
                    {
                        if (
                            !Guid.TryParse(context.Principal?.FindFirst("sid")?.Value, out var sessionId)
                            || !Guid.TryParse(context.Principal?.FindFirst("sub")?.Value, out var userId)
                        )
                        {
                            context.Fail("Invalid session.");
                            return;
                        }
                        var db = context.HttpContext.RequestServices.GetRequiredService<VygoDbContext>();
                        var now = context.HttpContext.RequestServices.GetRequiredService<TimeProvider>().GetUtcNow();
                        var active = await (
                            from session in db.AuthSessions
                            join user in db.Users on session.UserId equals user.Id
                            where
                                session.Id == sessionId
                                && session.UserId == userId
                                && session.RevokedAt == null
                                && session.ExpiresAt > now
                                && session.SecurityStamp == user.SecurityStamp
                                && !user.BusinessSuspended
                            select new { user.EmailConfirmed }
                        ).SingleOrDefaultAsync(context.HttpContext.RequestAborted);
                        if (active is null)
                            context.Fail("Session expired.");
                        else if (active.EmailConfirmed)
                            ((System.Security.Claims.ClaimsIdentity)context.Principal!.Identity!).AddClaim(
                                new("email_confirmed", "true")
                            );
                    },
                };
            });
        services.AddAuthorization();
        return services;
    }
}
