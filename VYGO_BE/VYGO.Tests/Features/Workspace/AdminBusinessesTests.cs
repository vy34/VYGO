using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Workspace.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

[Collection("Authentication")]
public sealed class AdminBusinessesTests(AuthApiFactory factory)
{
    [Fact]
    public async Task Moderation_RequiresCsrfTokenIssuedForTheAuthenticatedAdministrator()
    {
        var target = await Account("Buyer");
        using var targetClient = target.Client;
        var admin = await Account("Admin");
        using var client = admin.Client;
        var detail = await client.GetFromJsonAsync<JsonElement>($"/api/v1/admin/businesses/{target.Id}");
        var body = new
        {
            action = "Suspend",
            reason = "Testing authenticated CSRF protection",
            expectedVersion = detail.GetProperty("version").GetString(),
        };
        var authorization = client.DefaultRequestHeaders.Authorization;
        client.DefaultRequestHeaders.Authorization = null;
        var anonymousCsrf = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        client.DefaultRequestHeaders.Authorization = authorization;
        client.DefaultRequestHeaders.Remove("X-CSRF-TOKEN");
        client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", anonymousCsrf.GetProperty("token").GetString());
        var rejected = await client.PostAsJsonAsync($"/api/v1/admin/businesses/{target.Id}/moderation", body);
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        Assert.Equal(
            "CSRF_INVALID",
            (await rejected.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );
        var accepted = await Post(client, $"/api/v1/admin/businesses/{target.Id}/moderation", body);
        accepted.EnsureSuccessStatusCode();
        Assert.True((await accepted.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("suspended").GetBoolean());
    }

    private static async Task<HttpResponseMessage> Post(HttpClient client, string path, object body)
    {
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        client.DefaultRequestHeaders.Remove("X-CSRF-TOKEN");
        client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        return await client.PostAsJsonAsync(path, body);
    }

    [Theory]
    [InlineData("Seller", true)]
    [InlineData("Seller", false)]
    [InlineData("Buyer", false)]
    public async Task Moderation_RevokesAccess_HidesStorefront_AndRestoresPreviousState(string role, bool published)
    {
        var target = await Account(role);
        using var targetClient = target.Client;
        var admin = await Account("Admin");
        using var client = admin.Client;
        Guid? sellerId = null;
        string email;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            email = (await db.Users.SingleAsync(x => x.Id == target.Id)).Email!;
            if (role == "Seller")
            {
                var seller = new SellerProfile
                {
                    OwnerUserId = target.Id,
                    DisplayName = "Moderation Supplier",
                    Status = published ? SellerProfileStatus.Published : SellerProfileStatus.Draft,
                    CreatedAt = DateTimeOffset.UtcNow,
                    UpdatedAt = DateTimeOffset.UtcNow,
                };
                db.SellerProfiles.Add(seller);
                sellerId = seller.Id;
                await db.SaveChangesAsync();
            }
        }
        var detail = await client.GetFromJsonAsync<JsonElement>($"/api/v1/admin/businesses/{target.Id}");
        var version = detail.GetProperty("version").GetString();
        var suspend = new
        {
            action = "Suspend",
            reason = "Suspected fraudulent business",
            expectedVersion = version,
        };
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await Post(targetClient, $"/api/v1/admin/businesses/{target.Id}/moderation", suspend)).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await Post(
                    client,
                    $"/api/v1/admin/businesses/{target.Id}/moderation",
                    new
                    {
                        action = "Suspend",
                        reason = " ",
                        expectedVersion = version,
                    }
                )
            ).StatusCode
        );
        var response = await Post(client, $"/api/v1/admin/businesses/{target.Id}/moderation", suspend);
        response.EnsureSuccessStatusCode();
        var suspended = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(suspended.GetProperty("suspended").GetBoolean());
        Assert.Equal(HttpStatusCode.Unauthorized, (await targetClient.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await Post(targetClient, "/api/v1/auth/refresh", new { })).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await Post(targetClient, "/api/v1/auth/login", new { email, password = "Vygo_Test!2026" })).StatusCode
        );
        using var publicClient = factory.NewClient();
        if (sellerId.HasValue)
            Assert.Equal(
                HttpStatusCode.NotFound,
                (await publicClient.GetAsync($"/api/v1/suppliers/{sellerId}")).StatusCode
            );
        var filtered = await client.GetFromJsonAsync<JsonElement>(
            $"/api/v1/admin/businesses?search={email}&status=Suspended"
        );
        Assert.Single(filtered.GetProperty("items").EnumerateArray());
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await Post(client, $"/api/v1/admin/businesses/{target.Id}/moderation", suspend)).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.Conflict,
            (
                await Post(
                    client,
                    $"/api/v1/admin/businesses/{target.Id}/moderation",
                    new
                    {
                        action = "Restore",
                        reason = "Stale restore must be rejected",
                        expectedVersion = version,
                    }
                )
            ).StatusCode
        );
        response = await Post(
            client,
            $"/api/v1/admin/businesses/{target.Id}/moderation",
            new
            {
                action = "Restore",
                reason = "Business evidence reviewed",
                expectedVersion = suspended.GetProperty("version").GetString(),
            }
        );
        response.EnsureSuccessStatusCode();
        Assert.False((await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("suspended").GetBoolean());
        Assert.Equal(HttpStatusCode.Unauthorized, (await targetClient.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(
            HttpStatusCode.OK,
            (await Post(targetClient, "/api/v1/auth/login", new { email, password = "Vygo_Test!2026" })).StatusCode
        );
        if (sellerId.HasValue)
            Assert.Equal(
                published ? HttpStatusCode.OK : HttpStatusCode.NotFound,
                (await publicClient.GetAsync($"/api/v1/suppliers/{sellerId}")).StatusCode
            );
        var history = await client.GetFromJsonAsync<JsonElement>($"/api/v1/admin/businesses/{target.Id}/history");
        var events = history.GetProperty("items").EnumerateArray().ToArray();
        Assert.Equal(2, events.Length);
        Assert.Equal("Restore", events[0].GetProperty("action").GetString());
        Assert.Equal("Business evidence reviewed", events[0].GetProperty("reason").GetString());
        Assert.Equal("Business Contact", events[0].GetProperty("actorName").GetString());
        Assert.Equal("Suspend", events[1].GetProperty("action").GetString());
        using var auditScope = factory.Services.CreateScope();
        var auditDb = auditScope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.All(
            await auditDb.Set<BusinessModerationEvent>().Where(x => x.BusinessUserId == target.Id).ToListAsync(),
            x => Assert.Equal(admin.Id, x.ActorId)
        );
    }

    [Fact]
    public async Task Moderation_ProtectsSelfAndOtherAdministrators()
    {
        var first = await Account("Admin");
        using var client = first.Client;
        var second = await Account("Admin");
        using var other = second.Client;
        foreach (var id in new[] { first.Id, second.Id })
        {
            var detail = await client.GetFromJsonAsync<JsonElement>($"/api/v1/admin/businesses/{id}");
            Assert.False(detail.GetProperty("canModerate").GetBoolean());
            Assert.Equal(
                HttpStatusCode.Forbidden,
                (
                    await Post(
                        client,
                        $"/api/v1/admin/businesses/{id}/moderation",
                        new
                        {
                            action = "Suspend",
                            reason = "This action must be blocked",
                            expectedVersion = detail.GetProperty("version").GetString(),
                        }
                    )
                ).StatusCode
            );
        }
    }

    private async Task<(HttpClient Client, Guid Id)> Account(string role)
    {
        var client = factory.NewClient();
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        var email = $"{Guid.NewGuid():N}@businesses.test";
        var response = await Post(
            client,
            "/api/v1/auth/register",
            new
            {
                displayName = "Business Contact",
                companyName = "Business Test",
                email,
                password = "Vygo_Test!2026",
                role = role == "Admin" ? "Buyer" : role,
            }
        );
        response.EnsureSuccessStatusCode();
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        if (role == "Admin")
        {
            using var scope = factory.Services.CreateScope();
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            Assert.True(
                (await users.AddToRoleAsync((await users.FindByIdAsync(auth.User.Id.ToString()))!, "Admin")).Succeeded
            );
            var login = await Post(client, "/api/v1/auth/login", new { email, password = "Vygo_Test!2026" });
            login.EnsureSuccessStatusCode();
            auth = (await login.Content.ReadFromJsonAsync<AuthResponse>())!;
        }
        client.DefaultRequestHeaders.Authorization = new("Bearer", auth.AccessToken);
        return (client, auth.User.Id);
    }

    [Fact]
    public async Task Directory_RequiresAdmin_AndShowsUnsubmittedBuyersAndSellers()
    {
        using var anonymous = factory.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/v1/admin/businesses")).StatusCode);
        var buyer = await Account("Buyer");
        using var buyerClient = buyer.Client;
        var seller = await Account("Seller");
        using var sellerClient = seller.Client;
        Assert.Equal(HttpStatusCode.Forbidden, (await buyerClient.GetAsync("/api/v1/admin/businesses")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await sellerClient.GetAsync($"/api/v1/admin/businesses/{buyer.Id}")).StatusCode
        );
        var token = Guid.NewGuid().ToString("N");
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.OnboardingRecords.AddRange(
                new OnboardingRecord
                {
                    OwnerId = buyer.Id,
                    Role = "Buyer",
                    Completed = true,
                    DraftJson = JsonSerializer.Serialize(
                        new
                        {
                            profile = new
                            {
                                companyName = $"Buyer {token}",
                                taxId = token,
                                phone = "0123456789",
                                businessAddress = "Buyer address",
                            },
                        }
                    ),
                },
                new OnboardingRecord
                {
                    OwnerId = seller.Id,
                    Role = "Seller",
                    DraftJson = JsonSerializer.Serialize(
                        new { company = new { companyName = $"Seller {token}", taxId = token } }
                    ),
                }
            );
            await db.SaveChangesAsync();
        }
        var admin = await Account("Admin");
        using var client = admin.Client;
        var all = await client.GetFromJsonAsync<JsonElement>($"/api/v1/admin/businesses?search={token}");
        Assert.Equal(2, all.GetProperty("totalCount").GetInt32());
        var filtered = await client.GetFromJsonAsync<JsonElement>(
            $"/api/v1/admin/businesses?search={token}&role=Buyer&page=99"
        );
        Assert.Equal(1, filtered.GetProperty("page").GetInt32());
        var row = Assert.Single(filtered.GetProperty("items").EnumerateArray());
        Assert.Equal(buyer.Id, row.GetProperty("id").GetGuid());
        Assert.True(row.GetProperty("completed").GetBoolean());
        var detail = await client.GetFromJsonAsync<JsonElement>($"/api/v1/admin/businesses/{buyer.Id}");
        Assert.Equal("0123456789", detail.GetProperty("buyer").GetProperty("phone").GetString());
        Assert.False(detail.TryGetProperty("passwordHash", out _));
        Assert.False(detail.TryGetProperty("buyerDraft", out _));
        var sellerDetail = await client.GetFromJsonAsync<JsonElement>($"/api/v1/admin/businesses/{seller.Id}");
        Assert.False(sellerDetail.GetProperty("completed").GetBoolean());
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await client.GetAsync($"/api/v1/admin/businesses/{Guid.NewGuid()}")).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.GetAsync("/api/v1/admin/businesses?role=Admin")).StatusCode
        );
    }
}
