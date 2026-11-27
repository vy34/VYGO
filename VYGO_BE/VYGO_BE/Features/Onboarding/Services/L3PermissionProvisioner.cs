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
        var singleAdmin = configuration.GetValue("L3Provision:SingleAdmin", false);
        var permissions = permission switch
        {
            L3SecurityService.Reviewer => new[] { L3SecurityService.Reviewer },
            L3SecurityService.Approver => new[] { L3SecurityService.Approver },
            "both" => new[] { L3SecurityService.Reviewer, L3SecurityService.Approver },
            _ => throw new InvalidOperationException("Provide L3Provision:Permission (l3.review, l3.approve or both)."),
        };
        if (singleAdmin ? !string.IsNullOrEmpty(email) : string.IsNullOrEmpty(email))
            throw new InvalidOperationException("Provide either L3Provision:Email or L3Provision:SingleAdmin=true.");
        using var scope = services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        ApplicationUser user;
        if (singleAdmin)
        {
            var admins = await users.GetUsersInRoleAsync("Admin");
            if (admins.Count != 1)
                throw new InvalidOperationException(
                    "SingleAdmin requires exactly one existing Admin. Specify L3Provision:Email instead."
                );
            user = admins[0];
        }
        else
            user =
                await users.FindByEmailAsync(email!)
                ?? throw new InvalidOperationException("The account does not exist.");
        if (!await users.IsInRoleAsync(user, "Admin"))
            throw new InvalidOperationException("L3 permission can only be assigned to an existing Admin.");
        var existing = await users.GetClaimsAsync(user);
        var claims = permissions
            .Select(value => new Claim("permission", value))
            .Where(claim => existing.Any(x => x.Type == claim.Type && x.Value == claim.Value) == revoke)
            .ToArray();
        if (claims.Length == 0)
            return;
        var result = revoke ? await users.RemoveClaimsAsync(user, claims) : await users.AddClaimsAsync(user, claims);
        if (!result.Succeeded)
            throw new InvalidOperationException("Could not update L3 permission.");
    }
}
