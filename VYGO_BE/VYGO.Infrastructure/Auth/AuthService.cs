using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VYGO.Application.Auth;
using VYGO.Domain.Identity;
using VYGO.Infrastructure.Identity;
using VYGO.Infrastructure.Persistence;

namespace VYGO.Infrastructure.Auth;

public sealed class AuthService(VygoDbContext db, UserManager<ApplicationUser> users,
    TokenIssuer tokens, JwtSettings settings, TimeProvider clock) : IAuthService
{
    public async Task<AuthSessionResult> RegisterAsync(RegisterRequest request, CancellationToken cancellationToken)
    {
        if (request.Role is not (UserRoles.Buyer or UserRoles.Seller))
            throw new AuthException("ROLE_INVALID", 400);
        var companyName = request.CompanyName?.Trim() ?? string.Empty;
        if (companyName.Length == 0)
            throw new AuthException("VALIDATION_FAILED", 400,
                new Dictionary<string, string[]> { ["companyName"] = ["COMPANY_NAME_REQUIRED"] });
        if (companyName is { Length: < 2 or > 200 })
            throw new AuthException("VALIDATION_FAILED", 400,
                new Dictionary<string, string[]> { ["companyName"] = ["COMPANY_NAME_LENGTH"] });
        var email = request.Email.Trim();
        if (await users.FindByEmailAsync(email) is not null)
            throw new AuthException("EMAIL_IN_USE", 409);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(), UserName = email, Email = email,
            DisplayName = request.DisplayName.Trim(), CompanyName = companyName, CreatedAt = clock.GetUtcNow()
        };
        if (user.DisplayName.Length < 2) throw new AuthException("NAME_LENGTH", 400);
        try
        {
            EnsureSuccess(await users.CreateAsync(user, request.Password));
            EnsureSuccess(await users.AddToRoleAsync(user, request.Role));
            var result = await CreateSessionAsync(user, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return result;
        }
        catch (DbUpdateException exception) when (exception.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 })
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
            if (token is null) throw new AuthException("SESSION_EXPIRED", 401);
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
            if (session.RevokedAt.HasValue || session.ExpiresAt <= now || token.ExpiresAt <= now ||
                user is null || session.SecurityStamp != user.SecurityStamp)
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
                await db.AuthSessions.Where(x => x.Id == sessionId).ExecuteUpdateAsync(
                    setters => setters.SetProperty(x => x.RevokedAt, clock.GetUtcNow()), cancellationToken);
            throw new AuthException("SESSION_EXPIRED", 401);
        }
    }

    public async Task LogoutAsync(string? refreshToken, CancellationToken cancellationToken)
    {
        var token = await FindRefreshTokenAsync(refreshToken, cancellationToken);
        if (token is null) return;
        await db.AuthSessions.Where(x => x.Id == token.SessionId && x.RevokedAt == null)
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
            UserId = user.Id, SecurityStamp = user.SecurityStamp!,
            CreatedAt = now, ExpiresAt = now.AddDays(settings.RefreshTokenDays)
        };
        db.AuthSessions.Add(session);
        var refresh = tokens.CreateRefreshToken(session);
        db.RefreshTokens.Add(refresh.Entity);
        await db.SaveChangesAsync(cancellationToken);
        return new AuthSessionResult(tokens.Issue(await ToResponseAsync(user), session), refresh.Value, session.ExpiresAt);
    }

    private async Task<RefreshToken?> FindRefreshTokenAsync(string? value, CancellationToken cancellationToken)
    {
        if (string.IsNullOrEmpty(value) || value.Length > 256 ||
            !Guid.TryParseExact(value.Split('.')[0], "N", out var tokenId)) return null;
        var token = await db.RefreshTokens.Include(x => x.Session).SingleOrDefaultAsync(x => x.Id == tokenId, cancellationToken);
        return token is not null && TokenIssuer.Matches(value, token.TokenHash) ? token : null;
    }

    private async Task<AuthUserResponse> ToResponseAsync(ApplicationUser user) =>
        new(user.Id, user.DisplayName, user.Email!, (await users.GetRolesAsync(user)).ToArray(), user.CompanyName);

    private static void EnsureSuccess(IdentityResult result)
    {
        if (result.Succeeded) return;
        if (result.Errors.Any(x => x.Code is "DuplicateEmail" or "DuplicateUserName"))
            throw new AuthException("EMAIL_IN_USE", 409);
        var errors = result.Errors.GroupBy(x => x.Code.StartsWith("Password", StringComparison.Ordinal) ? "password" : "email")
            .ToDictionary(group => group.Key, group => group.Select(x => x.Code).ToArray());
        throw new AuthException("VALIDATION_FAILED", 400, errors);
    }
}
