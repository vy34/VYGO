using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Auth.Services;

public sealed class AuthService(
    VygoDbContext db,
    UserManager<ApplicationUser> users,
    TokenIssuer tokens,
    JwtSettings settings,
    TimeProvider clock,
    IAccountEmailSender emailSender,
    IConfiguration configuration
) : IAuthService
{
    public async Task SendAccountEmailAsync(string email, bool verification, CancellationToken ct)
    {
        var user = await users.FindByEmailAsync(email.Trim());
        if (user is null || (verification && user.EmailConfirmed))
            return;
        if (verification)
        {
            await emailSender.SendAsync(user.Email!, await users.GenerateEmailConfirmationTokenAsync(user), true, ct);
            return;
        }
        var now = clock.GetUtcNow();
        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6", CultureInfo.InvariantCulture);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        // Claim the send atomically: repeated requests must not replace a code already emailed.
        var changed = await db
            .Users.Where(x =>
                x.Id == user.Id && (x.PasswordResetCodeExpiresAt == null || x.PasswordResetCodeExpiresAt <= now)
            )
            .ExecuteUpdateAsync(
                s =>
                    s.SetProperty(x => x.PasswordResetCodeHash, HashResetCode(user, code))
                        .SetProperty(x => x.PasswordResetCodeExpiresAt, now.AddMinutes(1))
                        .SetProperty(x => x.PasswordResetCodeAttempts, 5),
                ct
            );
        if (changed == 0)
            return;
        await emailSender.SendAsync(user.Email!, code, false, ct);
        await transaction.CommitAsync(ct);
    }

    public async Task ConfirmEmailAsync(AccountTokenRequest request, CancellationToken ct)
    {
        var user = await users.FindByEmailAsync(request.Email.Trim());
        if (user is null || !(await users.ConfirmEmailAsync(user, request.Token)).Succeeded)
            throw new AuthException("ACCOUNT_TOKEN_INVALID", 400);
    }

    public async Task<PasswordResetCodeResponse> VerifyPasswordResetCodeAsync(
        AccountTokenRequest request,
        CancellationToken ct
    )
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var user = await users.FindByEmailAsync(request.Email.Trim());
        if (user is null)
            throw new AuthException("ACCOUNT_TOKEN_INVALID", 400);
        var now = clock.GetUtcNow();
        // This update serializes attempts and consumption, including requests on other servers.
        var attempted = await db
            .Users.Where(x => x.Id == user.Id && x.PasswordResetCodeExpiresAt > now && x.PasswordResetCodeAttempts > 0)
            .ExecuteUpdateAsync(
                s => s.SetProperty(x => x.PasswordResetCodeAttempts, x => x.PasswordResetCodeAttempts - 1),
                ct
            );
        await db.Entry(user).ReloadAsync(ct);
        if (
            attempted == 0
            || request.Token.Length != 6
            || !request.Token.All(char.IsAsciiDigit)
            || user.PasswordResetCodeHash != HashResetCode(user, request.Token)
        )
        {
            await transaction.CommitAsync(ct);
            throw new AuthException("ACCOUNT_TOKEN_INVALID", 400);
        }
        var grant = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var expiresAt = now.AddMinutes(5);
        user.PasswordResetCodeHash = HashResetGrant(user, grant);
        user.PasswordResetCodeExpiresAt = expiresAt;
        user.PasswordResetCodeAttempts = 0;
        EnsureSuccess(await users.UpdateAsync(user));
        await transaction.CommitAsync(ct);
        return new PasswordResetCodeResponse(grant, expiresAt);
    }

    public async Task ResetPasswordAsync(ResetPasswordRequest request, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var user = await users.FindByEmailAsync(request.Email.Trim());
        if (user is null || request.Token.Length != 64)
            throw new AuthException("ACCOUNT_TOKEN_INVALID", 400);
        var now = clock.GetUtcNow();
        var grantHash = HashResetGrant(user, request.Token);
        var consumed = await db
            .Users.Where(x =>
                x.Id == user.Id
                && x.PasswordResetCodeExpiresAt > now
                && x.PasswordResetCodeAttempts == 0
                && x.PasswordResetCodeHash == grantHash
            )
            .ExecuteUpdateAsync(
                s =>
                    s.SetProperty(x => x.PasswordResetCodeHash, (string?)null)
                        .SetProperty(x => x.PasswordResetCodeExpiresAt, (DateTimeOffset?)null),
                ct
            );
        if (consumed == 0)
            throw new AuthException("ACCOUNT_TOKEN_INVALID", 400);
        await db.Entry(user).ReloadAsync(ct);
        // Identity still owns password validation, hashing, and security-stamp rotation.
        var identityToken = await users.GeneratePasswordResetTokenAsync(user);
        var result = await users.ResetPasswordAsync(user, identityToken, request.Password);
        if (result.Errors.Any(x => x.Code == "InvalidToken"))
            throw new AuthException("ACCOUNT_TOKEN_INVALID", 400);
        EnsureSuccess(result);
        user.PasswordResetCodeHash = null;
        user.PasswordResetCodeExpiresAt = null;
        user.PasswordResetCodeAttempts = 0;
        EnsureSuccess(await users.UpdateAsync(user));
        EnsureSuccess(await users.ResetAccessFailedCountAsync(user));
        EnsureSuccess(await users.SetLockoutEndDateAsync(user, null));
        await RevokeSessionsAsync(user.Id, null, ct);
        await transaction.CommitAsync(ct);
    }

    public async Task<IReadOnlyList<SessionResponse>> SessionsAsync(
        Guid userId,
        Guid currentSession,
        CancellationToken ct
    ) =>
        await db
            .AuthSessions.AsNoTracking()
            .Where(x => x.UserId == userId && x.RevokedAt == null && x.ExpiresAt > clock.GetUtcNow())
            .OrderByDescending(x => x.CreatedAt)
            .Select(x => new SessionResponse(x.Id, x.CreatedAt, x.ExpiresAt, x.Id == currentSession))
            .ToListAsync(ct);

    public async Task RevokeSessionsAsync(Guid userId, Guid? sessionId, CancellationToken ct) =>
        await db
            .AuthSessions.Where(x =>
                x.UserId == userId && (!sessionId.HasValue || x.Id == sessionId) && x.RevokedAt == null
            )
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, clock.GetUtcNow()), ct);

    public async Task<AuthSessionResult> RegisterAsync(RegisterRequest request, CancellationToken cancellationToken)
    {
        if (request.Role is not (UserRoles.Buyer or UserRoles.Seller))
            throw new AuthException("ROLE_INVALID", 400);
        var companyName = request.CompanyName?.Trim() ?? string.Empty;
        if (companyName.Length == 0)
            throw new AuthException(
                "VALIDATION_FAILED",
                400,
                new Dictionary<string, string[]> { ["companyName"] = ["COMPANY_NAME_REQUIRED"] }
            );
        if (companyName is { Length: < 2 or > 200 })
            throw new AuthException(
                "VALIDATION_FAILED",
                400,
                new Dictionary<string, string[]> { ["companyName"] = ["COMPANY_NAME_LENGTH"] }
            );
        var email = request.Email.Trim();
        if (await users.FindByEmailAsync(email) is not null)
            throw new AuthException("EMAIL_IN_USE", 409);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            UserName = email,
            Email = email,
            DisplayName = request.DisplayName.Trim(),
            CompanyName = companyName,
            CreatedAt = clock.GetUtcNow(),
        };
        if (user.DisplayName.Length < 2)
            throw new AuthException("NAME_LENGTH", 400);
        try
        {
            EnsureSuccess(await users.CreateAsync(user, request.Password));
            EnsureSuccess(await users.AddToRoleAsync(user, request.Role));
            var result = await CreateSessionAsync(user, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return result;
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 })
        {
            throw new AuthException("EMAIL_IN_USE", 409);
        }
    }

    public async Task<AuthSessionResult> LoginAsync(LoginRequest request, CancellationToken cancellationToken)
    {
        var user = await users.FindByEmailAsync(request.Email.Trim());
        if (user is null || await users.IsLockedOutAsync(user))
            throw new AuthException("INVALID_CREDENTIALS", 401);
        if (!await users.CheckPasswordAsync(user, request.Password))
        {
            EnsureSuccess(await users.AccessFailedAsync(user));
            throw new AuthException("INVALID_CREDENTIALS", 401);
        }
        if (user.BusinessSuspended)
            throw new AuthException("BUSINESS_SUSPENDED", 403);
        EnsureSuccess(await users.ResetAccessFailedCountAsync(user));
        return await CreateSessionAsync(user, cancellationToken);
    }

    public async Task<AuthSessionResult> RefreshAsync(string? refreshToken, CancellationToken cancellationToken)
    {
        Guid sessionId = default;
        try
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            var token = await FindRefreshTokenAsync(refreshToken, cancellationToken);
            if (token is null)
                throw new AuthException("SESSION_EXPIRED", 401);
            var session = token.Session;
            sessionId = session.Id;
            var now = clock.GetUtcNow();
            if (token.ConsumedAt.HasValue)
            {
                session.RevokedAt ??= now;
                await db.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
                throw new AuthException("SESSION_EXPIRED", 401);
            }
            var user = await users.FindByIdAsync(session.UserId.ToString());
            if (
                session.RevokedAt.HasValue
                || session.ExpiresAt <= now
                || token.ExpiresAt <= now
                || user is null
                || user.BusinessSuspended
                || session.SecurityStamp != user.SecurityStamp
            )
                throw new AuthException("SESSION_EXPIRED", 401);

            token.ConsumedAt = now;
            var next = tokens.CreateRefreshToken(session);
            db.RefreshTokens.Add(next.Entity);
            await db.SaveChangesAsync(cancellationToken);
            var response = tokens.Issue(await ToResponseAsync(user), session);
            await transaction.CommitAsync(cancellationToken);
            return new AuthSessionResult(response, next.Value, session.ExpiresAt);
        }
        catch (DbUpdateConcurrencyException)
        {
            db.ChangeTracker.Clear();
            if (sessionId != Guid.Empty)
                await db
                    .AuthSessions.Where(x => x.Id == sessionId)
                    .ExecuteUpdateAsync(
                        setters => setters.SetProperty(x => x.RevokedAt, clock.GetUtcNow()),
                        cancellationToken
                    );
            throw new AuthException("SESSION_EXPIRED", 401);
        }
    }

    public async Task LogoutAsync(string? refreshToken, CancellationToken cancellationToken)
    {
        var token = await FindRefreshTokenAsync(refreshToken, cancellationToken);
        if (token is null)
            return;
        await db
            .AuthSessions.Where(x => x.Id == token.SessionId && x.RevokedAt == null)
            .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.RevokedAt, clock.GetUtcNow()), cancellationToken);
    }

    public async Task<AuthUserResponse?> GetUserAsync(Guid userId)
    {
        var user = await users.FindByIdAsync(userId.ToString());
        return user is null ? null : await ToResponseAsync(user);
    }

    private async Task<AuthSessionResult> CreateSessionAsync(ApplicationUser user, CancellationToken cancellationToken)
    {
        var now = clock.GetUtcNow();
        var session = new AuthSession
        {
            UserId = user.Id,
            SecurityStamp = user.SecurityStamp!,
            CreatedAt = now,
            ExpiresAt = now.AddDays(settings.RefreshTokenDays),
        };
        db.AuthSessions.Add(session);
        var refresh = tokens.CreateRefreshToken(session);
        db.RefreshTokens.Add(refresh.Entity);
        await db.SaveChangesAsync(cancellationToken);
        return new AuthSessionResult(
            tokens.Issue(await ToResponseAsync(user), session),
            refresh.Value,
            session.ExpiresAt
        );
    }

    private async Task<RefreshToken?> FindRefreshTokenAsync(string? value, CancellationToken cancellationToken)
    {
        if (
            string.IsNullOrEmpty(value)
            || value.Length > 256
            || !Guid.TryParseExact(value.Split('.')[0], "N", out var tokenId)
        )
            return null;
        var token = await db
            .RefreshTokens.Include(x => x.Session)
            .SingleOrDefaultAsync(x => x.Id == tokenId, cancellationToken);
        return token is not null && TokenIssuer.Matches(value, token.TokenHash) ? token : null;
    }

    private async Task<AuthUserResponse> ToResponseAsync(ApplicationUser user) =>
        new(
            user.Id,
            user.DisplayName,
            user.Email!,
            (await users.GetRolesAsync(user)).ToArray(),
            user.CompanyName,
            user.EmailConfirmed,
            configuration.GetValue("Auth:RequireConfirmedEmail", false)
        );

    private static string HashResetCode(ApplicationUser user, string code) =>
        Convert.ToHexString(
            SHA256.HashData(Encoding.UTF8.GetBytes($"password-reset:{user.Id}:{user.SecurityStamp}:{code}"))
        );

    private static string HashResetGrant(ApplicationUser user, string token) =>
        Convert.ToHexString(
            SHA256.HashData(Encoding.UTF8.GetBytes($"password-reset-grant:{user.Id}:{user.SecurityStamp}:{token}"))
        );

    private static void EnsureSuccess(IdentityResult result)
    {
        if (result.Succeeded)
            return;
        if (result.Errors.Any(x => x.Code is "DuplicateEmail" or "DuplicateUserName"))
            throw new AuthException("EMAIL_IN_USE", 409);
        var errors = result
            .Errors.GroupBy(x => x.Code.StartsWith("Password", StringComparison.Ordinal) ? "password" : "email")
            .ToDictionary(group => group.Key, group => group.Select(x => x.Code).ToArray());
        throw new AuthException("VALIDATION_FAILED", 400, errors);
    }
}
