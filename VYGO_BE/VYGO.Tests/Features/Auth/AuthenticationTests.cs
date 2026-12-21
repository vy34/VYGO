using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using Microsoft.Net.Http.Headers;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Auth.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

[CollectionDefinition("Authentication", DisableParallelization = true)]
public sealed class AuthenticationCollection : ICollectionFixture<AuthApiFactory> { }

[Collection("Authentication")]
public sealed class AuthenticationTests(AuthApiFactory factory)
{
    private const string Password = "Vygo_Test!2026";

    private static string Email() => $"test-{Guid.NewGuid():N}@example.test";

    private static async Task<HttpResponseMessage> PostAsync(HttpClient client, string action, object? body = null)
    {
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/auth/{action}");
        request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        if (body is not null)
            request.Content = JsonContent.Create(body);
        return await client.SendAsync(request);
    }

    private static async Task<AuthResponse> RegisterAsync(
        HttpClient client,
        string role = "Buyer",
        string? email = null
    )
    {
        var response = await PostAsync(
            client,
            "register",
            new
            {
                displayName = "Nguyễn VYGO",
                companyName = "VYGO Test",
                email = email ?? Email(),
                password = Password,
                role,
            }
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
    }

    [Theory]
    [InlineData("Buyer", "buyer", "seller")]
    [InlineData("Seller", "seller", "buyer")]
    public async Task Registration_GrantsOnlyChosenRole_AndServerEnforcesIt(string role, string allowed, string denied)
    {
        using var client = factory.NewClient();
        var session = await RegisterAsync(client, role);
        Assert.Equal([role], session.User.Roles);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/workspaces/{allowed}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync($"/api/v1/workspaces/{denied}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/workspaces/admin")).StatusCode);
    }

    [Theory]
    [InlineData("Admin")]
    [InlineData("Buyer,Admin")]
    [InlineData("Unknown")]
    public async Task PublicRegistration_RejectsPrivilegedOrUnknownRoles(string role)
    {
        using var client = factory.NewClient();
        var response = await PostAsync(
            client,
            "register",
            new
            {
                displayName = "Invalid Role",
                companyName = "VYGO Test",
                email = Email(),
                password = Password,
                role,
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Theory]
    [InlineData("Buyer")]
    [InlineData("Seller")]
    public async Task CompanyName_IsStoredSeparately_AndReturnedAcrossSessions(string role)
    {
        using var client = factory.NewClient();
        var email = Email();
        const string company = "Hợp tác xã Nông sản Việt";
        var response = await PostAsync(
            client,
            "register",
            new
            {
                displayName = "Nguyễn Văn An",
                companyName = $"  {company}  ",
                email,
                password = Password,
                role,
            }
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var session = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        Assert.Equal(company, session.User.CompanyName);
        Assert.Equal("Nguyễn Văn An", session.User.DisplayName);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            Assert.Equal(
                company,
                (await db.Users.AsNoTracking().SingleAsync(x => x.Id == session.User.Id)).CompanyName
            );
        }
        var login = await PostAsync(client, "login", new { email, password = Password });
        var loggedIn = (await login.Content.ReadFromJsonAsync<AuthResponse>())!;
        Assert.Equal(company, loggedIn.User.CompanyName);
        var refresh = await PostAsync(client, "refresh");
        var refreshed = (await refresh.Content.ReadFromJsonAsync<AuthResponse>())!;
        Assert.Equal(company, refreshed.User.CompanyName);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", refreshed.AccessToken);
        Assert.Equal(company, (await client.GetFromJsonAsync<AuthUserResponse>("/api/v1/auth/me"))!.CompanyName);
    }

    [Theory]
    [InlineData("Buyer", null)]
    [InlineData("Buyer", "")]
    [InlineData("Buyer", "   ")]
    [InlineData("Seller", null)]
    [InlineData("Seller", "")]
    [InlineData("Seller", "   ")]
    public async Task Registration_RequiresCompanyName(string role, string? companyName)
    {
        using var client = factory.NewClient();
        var response = await PostAsync(
            client,
            "register",
            new
            {
                displayName = "Nông dân Việt",
                companyName,
                email = Email(),
                password = Password,
                role,
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("COMPANY_NAME_REQUIRED", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("Buyer")]
    [InlineData("Seller")]
    public async Task Registration_RejectsMissingCompanyName(string role)
    {
        using var client = factory.NewClient();
        var response = await PostAsync(
            client,
            "register",
            new
            {
                displayName = "Company representative",
                email = Email(),
                password = Password,
                role,
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("COMPANY_NAME_REQUIRED", await response.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData(1)]
    [InlineData(201)]
    public async Task Registration_RejectsInvalidCompanyNameLength(int length)
    {
        using var client = factory.NewClient();
        var response = await PostAsync(
            client,
            "register",
            new
            {
                displayName = "Company representative",
                companyName = new string('A', length),
                email = Email(),
                password = Password,
                role = "Seller",
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("COMPANY_NAME_LENGTH", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Registration_CannotInjectExtraRolesOrAnotherUserId()
    {
        using var client = factory.NewClient();
        var injected = Guid.NewGuid();
        var response = await PostAsync(
            client,
            "register",
            new
            {
                displayName = "Buyer",
                companyName = "VYGO Test",
                email = Email(),
                password = Password,
                role = "Buyer",
                roles = new[] { "Admin" },
                userId = injected,
            }
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var session = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        Assert.Equal(["Buyer"], session.User.Roles);
        Assert.NotEqual(injected, session.User.Id);
    }

    [Fact]
    public async Task Registration_RejectsWeakPasswords_AndInvalidNames()
    {
        using var client = factory.NewClient();
        var response = await PostAsync(
            client,
            "register",
            new
            {
                displayName = "Valid Name",
                companyName = "VYGO Test",
                email = Email(),
                password = "alllowercase123",
                role = "Buyer",
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var name = await PostAsync(
            client,
            "register",
            new
            {
                displayName = "   ",
                companyName = "VYGO Test",
                email = Email(),
                password = Password,
                role = "Buyer",
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, name.StatusCode);
    }

    [Fact]
    public async Task DuplicateEmail_IsCaseInsensitive_AndDoesNotCreateSecondUser()
    {
        using var client = factory.NewClient();
        var email = Email();
        await RegisterAsync(client, email: email);
        var response = await PostAsync(
            client,
            "register",
            new
            {
                displayName = "Duplicate",
                companyName = "VYGO Test",
                email = email.ToUpperInvariant(),
                password = Password,
                role = "Seller",
            }
        );
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Contains("EMAIL_IN_USE", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task AnonymousAndForgedBearer_CannotReadMeOrWorkspaces()
    {
        using var client = factory.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/workspaces/admin")).StatusCode);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "forged.invalid.token");
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/workspaces/buyer")).StatusCode);
    }

    [Fact]
    public async Task Me_UsesAuthenticatedIdentity_AndDoesNotExposeCredentialFields()
    {
        using var client = factory.NewClient();
        var session = await RegisterAsync(client);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        var response = await client.GetAsync("/api/v1/auth/me");
        var user = await response.Content.ReadFromJsonAsync<AuthUserResponse>();
        Assert.Equal(session.User.Id, user!.Id);
        Assert.Equal(session.User.Email, user.Email);
        var body = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("password", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("securityStamp", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("refreshToken", body, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Login_AcceptsCorrectPassword_AndLocksAfterFiveFailures()
    {
        using var client = factory.NewClient();
        var email = Email();
        await RegisterAsync(client, email: email);
        Assert.Equal(
            HttpStatusCode.OK,
            (await PostAsync(client, "login", new { email, password = Password })).StatusCode
        );
        for (var attempt = 0; attempt < 5; attempt++)
            Assert.Equal(
                HttpStatusCode.Unauthorized,
                (await PostAsync(client, "login", new { email, password = "wrong-password" })).StatusCode
            );
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await PostAsync(client, "login", new { email, password = Password })).StatusCode
        );
    }

    [Fact]
    public async Task Refresh_RotatesHttpOnlyCookie_AndWorksWithoutBearer()
    {
        using var client = factory.NewClient();
        var registered = await PostAsync(
            client,
            "register",
            new
            {
                displayName = "Refresh",
                companyName = "VYGO Test",
                email = Email(),
                password = Password,
                role = "Buyer",
            }
        );
        var cookie = registered.Headers.GetValues("Set-Cookie").Single(x => x.StartsWith("vygo.refresh="));
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=strict", cookie, StringComparison.OrdinalIgnoreCase);
        var expires = SetCookieHeaderValue.Parse(cookie).Expires;
        Assert.NotNull(expires);
        var response = await PostAsync(client, "refresh");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var rotated = response.Headers.GetValues("Set-Cookie").Single(x => x.StartsWith("vygo.refresh="));
        Assert.NotEqual(cookie.Split(';')[0], rotated.Split(';')[0]);
        Assert.Equal(expires, SetCookieHeaderValue.Parse(rotated).Expires);
        var access = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", access.AccessToken);
        var sessions = await client.GetFromJsonAsync<SessionResponse[]>("/api/v1/auth/sessions");
        var session = Assert.Single(sessions!);
        Assert.Equal(TimeSpan.FromDays(30), session.ExpiresAt - session.CreatedAt);
        Assert.Equal(session.ExpiresAt.ToUnixTimeSeconds(), expires.Value.ToUnixTimeSeconds());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
    }

    [Fact]
    public async Task UsedRefreshToken_ReplayRevokesSessionIncludingLatestAccessToken()
    {
        using var client = factory.NewClient();
        var registered = await PostAsync(
            client,
            "register",
            new
            {
                displayName = "Replay",
                companyName = "VYGO Test",
                email = Email(),
                password = Password,
                role = "Buyer",
            }
        );
        var stolenCookie = registered
            .Headers.GetValues("Set-Cookie")
            .Single(x => x.StartsWith("vygo.refresh="))
            .Split(';')[0];
        var refreshed = await PostAsync(client, "refresh");
        var session = (await refreshed.Content.ReadFromJsonAsync<AuthResponse>())!;
        using var replay = factory.NewClient(cookies: false);
        var csrfResponse = await replay.GetAsync("/api/v1/auth/csrf");
        var csrf = await csrfResponse.Content.ReadFromJsonAsync<JsonElement>();
        var csrfCookie = csrfResponse
            .Headers.GetValues("Set-Cookie")
            .Single(x => x.StartsWith("vygo.csrf="))
            .Split(';')[0];
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/refresh");
        request.Headers.Add("Cookie", $"{stolenCookie}; {csrfCookie}");
        request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        Assert.Equal(HttpStatusCode.Unauthorized, (await replay.SendAsync(request)).StatusCode);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Logout_RevokesBearerAndRefresh_AndIsIdempotent()
    {
        using var client = factory.NewClient();
        var session = await RegisterAsync(client);
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(client, "logout")).StatusCode);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
        client.DefaultRequestHeaders.Authorization = null;
        Assert.Equal(HttpStatusCode.Unauthorized, (await PostAsync(client, "refresh")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(client, "logout")).StatusCode);
    }

    [Theory]
    [InlineData("register")]
    [InlineData("login")]
    [InlineData("refresh")]
    [InlineData("logout")]
    public async Task MutationWithoutCsrf_IsRejected(string action)
    {
        using var client = factory.NewClient();
        var response = await client.PostAsJsonAsync(
            $"/api/v1/auth/{action}",
            new { email = Email(), password = Password }
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("CSRF_INVALID", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task PasswordAndRefreshToken_AreHashedInSql()
    {
        using var client = factory.NewClient();
        var session = await RegisterAsync(client);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var user = await db.Users.SingleAsync(x => x.Id == session.User.Id);
        Assert.NotEqual(Password, user.PasswordHash);
        var token = await db.RefreshTokens.SingleAsync(x =>
            db.AuthSessions.Any(s => s.Id == x.SessionId && s.UserId == user.Id)
        );
        Assert.Equal(64, token.TokenHash.Length);
        Assert.All(token.TokenHash, character => Assert.True(char.IsAsciiHexDigit(character)));
    }

    [Fact]
    public async Task ExpiredSignedBearer_IsRejected()
    {
        using var client = factory.NewClient();
        var session = await RegisterAsync(client);
        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(session.AccessToken);
        var settings = factory.Services.GetRequiredService<JwtSettings>();
        var expired = new JwtSecurityToken(
            settings.Issuer,
            settings.Audience,
            jwt.Claims,
            DateTime.UtcNow.AddHours(-2),
            DateTime.UtcNow.AddMinutes(-2),
            new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(settings.SigningKey)),
                SecurityAlgorithms.HmacSha256
            )
        );
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer",
            new JwtSecurityTokenHandler().WriteToken(expired)
        );
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
    }

    [Fact]
    public async Task ProvisionedAdmin_CanAccessOnlyAdminWorkspace()
    {
        var email = Email();
        await AdminProvisioner.ProvisionAsync(
            factory.Services,
            new ConfigurationBuilder()
                .AddInMemoryCollection(
                    new Dictionary<string, string?>
                    {
                        ["BootstrapAdmin:Email"] = email,
                        ["BootstrapAdmin:Password"] = Password,
                    }
                )
                .Build()
        );
        using var client = factory.NewClient();
        var response = await PostAsync(client, "login", new { email, password = Password });
        var session = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/workspaces/admin")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/workspaces/seller")).StatusCode);
    }

    [Fact]
    public async Task BootstrapAdmin_DoesNotPromoteAnExistingBuyer()
    {
        using var client = factory.NewClient();
        var session = await RegisterAsync(client);
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["BootstrapAdmin:Email"] = session.User.Email,
                    ["BootstrapAdmin:Password"] = Password,
                }
            )
            .Build();
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            AdminProvisioner.ProvisionAsync(factory.Services, configuration)
        );
        using var scope = factory.Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var user = (await users.FindByIdAsync(session.User.Id.ToString()))!;
        Assert.False(await users.IsInRoleAsync(user, UserRoles.Admin));
    }

    [Fact]
    public async Task Logout_OnlyRevokesTheCurrentDeviceSession()
    {
        using var first = factory.NewClient();
        var account = await RegisterAsync(first);
        using var second = factory.NewClient();
        var login = await PostAsync(second, "login", new { email = account.User.Email, password = Password });
        var otherSession = (await login.Content.ReadFromJsonAsync<AuthResponse>())!;
        await PostAsync(first, "logout");
        second.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", otherSession.AccessToken);
        Assert.Equal(HttpStatusCode.OK, (await second.GetAsync("/api/v1/auth/me")).StatusCode);
    }

    [Fact]
    public async Task ExpiredSession_RejectsBothBearerAndRefresh()
    {
        using var client = factory.NewClient();
        var session = await RegisterAsync(client);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db
                .AuthSessions.Where(x => x.UserId == session.User.Id)
                .ExecuteUpdateAsync(setters =>
                    setters.SetProperty(x => x.ExpiresAt, DateTimeOffset.UtcNow.AddMinutes(-1))
                );
        }
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
        client.DefaultRequestHeaders.Authorization = null;
        Assert.Equal(HttpStatusCode.Unauthorized, (await PostAsync(client, "refresh")).StatusCode);
    }

    [Fact]
    public async Task AuthRateLimit_Returns429()
    {
        using var limited = factory.WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration(
                (_, config) =>
                    config.AddInMemoryCollection(
                        new Dictionary<string, string?> { ["Auth:RateLimitPermitLimit"] = "2" }
                    )
            )
        );
        using var client = limited.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/auth/csrf")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/auth/csrf")).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.GetAsync("/api/v1/auth/csrf")).StatusCode);
    }
}
