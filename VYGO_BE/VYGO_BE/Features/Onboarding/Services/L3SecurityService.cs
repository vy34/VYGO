using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed class L3SecurityService(VygoDbContext db, UserManager<ApplicationUser> users, TimeProvider clock)
{
    public const string Reviewer = "l3.review";
    public const string Approver = "l3.approve";
    private DateTimeOffset Now => clock.GetUtcNow();

    public async Task<bool> IsSellerAsync(Guid actor, CancellationToken ct) =>
        await (
            from ur in db.UserRoles
            join r in db.Roles on ur.RoleId equals r.Id
            where ur.UserId == actor && r.Name == "Seller"
            select ur
        ).AnyAsync(ct);

    public IQueryable<Guid> AdminsWithPermission(string permission) =>
        (
            from ur in db.UserRoles
            join r in db.Roles on ur.RoleId equals r.Id
            where r.Name == "Admin" && db.UserClaims.Any(
                x => x.UserId == ur.UserId && x.ClaimType == "permission" && x.ClaimValue == permission
            )
            select ur.UserId
        );

    public Task<bool> HasAsync(Guid actor, string permission, CancellationToken ct) =>
        AdminsWithPermission(permission).AnyAsync(id => id == actor, ct);

    public async Task DemandAsync(Guid actor, Guid session, string permission, CancellationToken ct)
    {
        if (!await HasAsync(actor, permission, ct))
            throw new OnboardingException("L3_PERMISSION_REQUIRED", 403);
        if (!await RecentAsync(actor, session, ct))
            throw new OnboardingException("L3_MFA_REQUIRED", 403);
    }

    private async Task<bool> RecentAsync(Guid actor, Guid session, CancellationToken ct) =>
        await (
            from m in db.Set<L3MfaSession>()
            join s in db.AuthSessions on m.SessionId equals s.Id
            join u in db.Users on m.UserId equals u.Id
            where
                m.SessionId == session
                && m.UserId == actor
                && s.UserId == actor
                && s.RevokedAt == null
                && s.ExpiresAt > Now
                && u.TwoFactorEnabled
                && s.SecurityStamp == u.SecurityStamp
                && m.SecurityStamp == u.SecurityStamp
                && m.VerifiedAt > Now.AddMinutes(-10)
            select m
        ).AnyAsync(ct);

    public async Task<L3MfaStatus> StatusAsync(Guid actor, Guid session, CancellationToken ct) =>
        new(
            (await User(actor)).TwoFactorEnabled,
            await RecentAsync(actor, session, ct),
            await HasAsync(actor, Reviewer, ct),
            await HasAsync(actor, Approver, ct)
        );

    private async Task<ApplicationUser> User(Guid actor) =>
        await users.FindByIdAsync(actor.ToString()) ?? throw new OnboardingException("L3_ACCOUNT_NOT_FOUND", 401);

    private async Task<ApplicationUser> Password(Guid actor, string password, CancellationToken ct)
    {
        if (!await HasAsync(actor, Reviewer, ct) && !await HasAsync(actor, Approver, ct))
            throw new OnboardingException("L3_PERMISSION_REQUIRED", 403);
        var user = await User(actor);
        if (await users.IsLockedOutAsync(user))
            throw new OnboardingException("L3_MFA_INVALID", 400);
        if (!await users.CheckPasswordAsync(user, password))
        {
            Ensure(await users.AccessFailedAsync(user));
            throw new OnboardingException("L3_MFA_INVALID", 400);
        }
        return user;
    }

    private static void Ensure(IdentityResult result)
    {
        if (!result.Succeeded)
            throw new OnboardingException("L3_SECURITY_CHANGED", 409);
    }

    private async Task SyncStamp(ApplicationUser user, Guid session, CancellationToken ct)
    {
        var current =
            await db.AuthSessions.SingleOrDefaultAsync(
                x => x.Id == session && x.UserId == user.Id && x.RevokedAt == null && x.ExpiresAt > Now,
                ct
            ) ?? throw new OnboardingException("L3_SESSION_EXPIRED", 401);
        current.SecurityStamp = user.SecurityStamp!;
        await db
            .AuthSessions.Where(x => x.UserId == user.Id && x.Id != session && x.RevokedAt == null)
            .ExecuteUpdateAsync(x => x.SetProperty(s => s.RevokedAt, Now), ct);
    }

    public async Task<L3MfaSetup> SetupAsync(Guid actor, Guid session, L3MfaRequest request, CancellationToken ct)
    {
        var user = await Password(actor, request.Password, ct);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(actor, ct);
        await db.Entry(user).ReloadAsync(ct);
        if (user.TwoFactorEnabled)
            throw new OnboardingException("L3_MFA_ALREADY_ENABLED", 409);
        var key = await users.GetAuthenticatorKeyAsync(user);
        if (string.IsNullOrEmpty(key))
        {
            Ensure(await users.ResetAuthenticatorKeyAsync(user));
            key = await users.GetAuthenticatorKeyAsync(user);
            await SyncStamp(user, session, ct);
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(
            key!,
            "otpauth://totp/" + Uri.EscapeDataString("VYGO:" + user.Email) + "?secret=" + key + "&issuer=VYGO&digits=6"
        );
    }

    public async Task<string[]> VerifyAsync(
        Guid actor,
        Guid session,
        L3MfaRequest request,
        bool enroll,
        bool regenerate,
        CancellationToken ct
    )
    {
        var user = await Password(actor, request.Password, ct);
        var code = request.Code.Replace(" ", "").Replace("-", "");
        // Verify before opening the transaction so failed-attempt accounting is retained.
        if (
            !request.RecoveryCode
            && !await users.VerifyTwoFactorTokenAsync(user, users.Options.Tokens.AuthenticatorTokenProvider, code)
        )
        {
            Ensure(await users.AccessFailedAsync(user));
            throw new OnboardingException("L3_MFA_INVALID", 400);
        }
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(actor, ct);
        await db.Entry(user).ReloadAsync(ct);
        if (await users.IsLockedOutAsync(user))
            throw new OnboardingException("L3_MFA_INVALID", 400);
        if (
            !request.RecoveryCode
            && !await users.VerifyTwoFactorTokenAsync(user, users.Options.Tokens.AuthenticatorTokenProvider, code)
        )
            throw new OnboardingException("L3_MFA_STATE_CHANGED", 409);
        if (enroll == user.TwoFactorEnabled || (enroll && request.RecoveryCode))
            throw new OnboardingException("L3_MFA_STATE_CHANGED", 409);
        if (request.RecoveryCode)
        {
            if (!(await users.RedeemTwoFactorRecoveryCodeAsync(user, request.Code.Replace(" ", ""))).Succeeded)
            {
                await tx.CommitAsync(ct);
                Ensure(await users.AccessFailedAsync(user));
                throw new OnboardingException("L3_MFA_INVALID", 400);
            }
        }
        else
        {
            // Do not allow one authenticator code to authorize multiple sessions/actions.
            var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(actor + ":" + code)));
            var used = await db.Set<L3MfaUse>().FindAsync([actor, hash], ct);
            if (used is not null && used.UsedAt > Now.AddMinutes(-2))
                throw new OnboardingException("L3_MFA_CODE_USED", 409);
            if (used is null)
            {
                used = new() { UserId = actor, CodeHash = hash };
                db.Add(used);
            }
            used.UsedAt = Now;
        }
        string[] recovery = [];
        if (enroll)
        {
            Ensure(await users.SetTwoFactorEnabledAsync(user, true));
            await SyncStamp(user, session, ct);
        }
        if (enroll || regenerate)
            recovery = (await users.GenerateNewTwoFactorRecoveryCodesAsync(user, 10))?.ToArray() ?? [];
        Ensure(await users.ResetAccessFailedCountAsync(user));
        var proof = await db.Set<L3MfaSession>().FindAsync([session], ct);
        if (proof is null)
        {
            proof = new() { SessionId = session, UserId = actor };
            db.Add(proof);
        }
        proof.SecurityStamp = user.SecurityStamp!;
        proof.VerifiedAt = Now;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return recovery;
    }

    public async Task<L3MfaSetup> RotateAsync(Guid actor, Guid session, L3MfaRequest request, CancellationToken ct)
    {
        // Rotation requires the password AND the old authenticator or a one-time
        // recovery code. A recently verified session alone cannot reset the key.
        await VerifyAsync(actor, session, request, false, false, ct);
        var user = await User(actor);
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Lock(actor, ct);
        await db.Entry(user).ReloadAsync(ct);
        Ensure(await users.SetTwoFactorEnabledAsync(user, false));
        Ensure(await users.ResetAuthenticatorKeyAsync(user));
        await SyncStamp(user, session, ct);
        await db.Set<L3MfaSession>().Where(x => x.UserId == actor).ExecuteDeleteAsync(ct);
        var key = (await users.GetAuthenticatorKeyAsync(user))!;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return new(
            key,
            "otpauth://totp/" + Uri.EscapeDataString("VYGO:" + user.Email) + "?secret=" + key + "&issuer=VYGO&digits=6"
        );
    }

    private Task Lock(Guid actor, CancellationToken ct) =>
        db.Database.ExecuteSqlInterpolatedAsync(
            $"DECLARE @r int; EXEC @r=sp_getapplock @Resource={"VYGO:L3MFA:" + actor}, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=10000; IF @r<0 THROW 51001, 'Security busy', 1;",
            ct
        );
}
