using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Suppliers.Services;

public static partial class MarketplaceSeeder
{
    private static async Task SeedBuyerAsync(
        VygoDbContext db,
        UserManager<ApplicationUser> users,
        BuyerEntry entry,
        string password,
        Result result
    )
    {
        var email = BuyerEmail(entry.TaxId);
        var user = await users.FindByEmailAsync(email);
        if (user is not null)
        {
            await EnsurePasswordAsync(users, user, password);
            result.Skipped.Add(email);
            return;
        }
        user = NewUser(email, entry.Name);
        Ensure(await users.CreateAsync(user, password));
        Ensure(await users.AddToRoleAsync(user, UserRoles.Buyer));
        // Same shape the buyer onboarding page saves (BuyerProfile in the frontend).
        var profile = new
        {
            companyName = entry.Name,
            country = entry.Country,
            region = "asia",
            companySize = entry.CompanySize,
            businessType = entry.BusinessType,
            website = entry.Website,
            contactName = "Phòng Thu mua",
            contactEmail = email,
            phone = "",
            taxId = entry.TaxId,
            registrationNumber = entry.TaxId,
            businessAddress = Truncate(entry.Address, 200),
            recipientName = "",
            recipientPhone = "",
            deliveryAddress = Truncate(entry.Address, 200),
            postalCode = "",
            currency = "VND",
            paymentTerms = "",
            packaging = "",
            sampleRequirements = "",
            category = entry.Categories[0],
            categories = entry.Categories,
            specifications = entry.Needs,
            quantity = entry.Quantity,
            unit = entry.Unit,
            frequency = entry.Frequency,
            destination = "",
            incoterm = "negotiated",
            budget = "",
            productEmailOptIn = false,
            verificationLevel = "0",
            requireVerifiedL3Scope = false,
            certificates = Array.Empty<string>(),
            factoryAudit = false,
            traceability = false,
            otherCriteria = "",
        };
        db.OnboardingRecords.Add(
            new OnboardingRecord
            {
                OwnerId = user.Id,
                Role = UserRoles.Buyer,
                Completed = true,
                UpdatedAt = DateTimeOffset.UtcNow,
                DraftJson = JsonSerializer.Serialize(
                    new
                    {
                        profile,
                        step = 3,
                        completed = true,
                    },
                    Json
                ),
            }
        );
        result.Buyers++;
        result.Created.Add(email);
    }

    private static ApplicationUser NewUser(string email, string name) =>
        new()
        {
            Id = Guid.NewGuid(),
            UserName = email,
            Email = email,
            // Reserved .invalid domain: nothing can be delivered, so confirmation is moot.
            EmailConfirmed = true,
            DisplayName = name,
            CompanyName = name,
            SecurityStamp = Guid.NewGuid().ToString(),
        };

    private static async Task EnsurePasswordAsync(
        UserManager<ApplicationUser> users,
        ApplicationUser user,
        string password
    )
    {
        if (!await users.HasPasswordAsync(user))
            Ensure(await users.AddPasswordAsync(user, password));
    }
}
