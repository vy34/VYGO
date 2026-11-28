using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Models;

namespace VYGO.Api.Features.Auth.Services;

public static class AdminProvisioner
{
    public static async Task ProvisionAsync(IServiceProvider serviceProvider, IConfiguration configuration)
    {
        var email = configuration["BootstrapAdmin:Email"]?.Trim();
        var password = configuration["BootstrapAdmin:Password"];
        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
            throw new InvalidOperationException(
                "Set BootstrapAdmin__Email and BootstrapAdmin__Password for --bootstrap-admin."
            );
        await using var scope = serviceProvider.CreateAsyncScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        if (await users.FindByEmailAsync(email) is not null)
            throw new InvalidOperationException(
                "Account already exists. Existing accounts are never promoted by this command."
            );
        var db = scope.ServiceProvider.GetRequiredService<VYGO.Api.Shared.Persistence.VygoDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid(),
            UserName = email,
            Email = email,
            DisplayName = "VYGO Admin",
        };
        var created = await users.CreateAsync(user, password);
        if (!created.Succeeded)
            throw new InvalidOperationException(string.Join(", ", created.Errors.Select(x => x.Code)));
        var assigned = await users.AddToRoleAsync(user, UserRoles.Admin);
        if (!assigned.Succeeded)
            throw new InvalidOperationException(string.Join(", ", assigned.Errors.Select(x => x.Code)));
        await transaction.CommitAsync();
    }
}
