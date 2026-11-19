using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Models;

namespace VYGO.Api.Features.Onboarding.Services;

public static class L3PermissionProvisioner
{
    public static async Task RunAsync(IServiceProvider services, IConfiguration configuration)
    {
        var email = configuration["L3Provision:Email"]?.Trim();
        var permission = configuration["L3Provision:Permission"];
        var revoke = configuration.GetValue("L3Provision:Revoke", false);
        if (string.IsNullOrEmpty(email) || permission is not (L3SecurityService.Reviewer or L3SecurityService.Approver))
            throw new InvalidOperationException("Provide L3Provision:Email and L3Provision:Permission (l3.review or l3.approve).");
        using var scope = services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var user = await users.FindByEmailAsync(email) ?? throw new InvalidOperationException("The account does not exist.");
        if (!await users.IsInRoleAsync(user, "Admin")) throw new InvalidOperationException("L3 permission can only be assigned to an existing Admin.");
        var claim = new Claim("permission", permission);
        var present = (await users.GetClaimsAsync(user)).Any(x => x.Type == claim.Type && x.Value == claim.Value);
        if (present == !revoke) return;
        var result = revoke ? await users.RemoveClaimAsync(user, claim) : await users.AddClaimAsync(user, claim);
        if (!result.Succeeded) throw new InvalidOperationException("Could not update L3 permission.");
    }
}
