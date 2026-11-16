using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Application.Auth;
using VYGO.Infrastructure.Identity;
using VYGO.Infrastructure.Persistence;
using Xunit;

namespace VYGO.Tests;

[Collection("Authentication")]
public sealed class AccountLifecycleTests(AuthApiFactory factory)
{
    private const string Password = "Vygo_Test!2026";
    private const string NewPassword = "Vygo_New!2026";
    private static async Task<HttpResponseMessage> Send(HttpClient client, string path, object? body = null, HttpMethod? method = null)
    {
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        using var request = new HttpRequestMessage(method ?? HttpMethod.Post, "/api/v1/auth/" + path);
        request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        if (body is not null) request.Content = JsonContent.Create(body);
        return await client.SendAsync(request);
    }
    private static async Task<AuthResponse> Register(HttpClient client)
    {
        var response = await Send(client, "register", new { displayName = "Lifecycle Test", companyName = "VYGO Test", email = $"lifecycle-{Guid.NewGuid():N}@example.test", password = Password, role = "Buyer" });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
    }

    [Fact]
    public async Task DefaultLogin_DoesNotRequireVerification_OrSendAccountEmail()
    {
        using var client = factory.NewClient();
        var account = await Register(client);
        Assert.False(account.User.EmailVerificationRequired);
        Assert.False(account.User.EmailConfirmed);
        client.DefaultRequestHeaders.Authorization = new("Bearer", account.AccessToken);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/workspaces/buyer")).StatusCode);
        var login = await Send(client, "login", new { account.User.Email, password = Password });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.False(factory.AccountEmails.Tokens.ContainsKey((account.User.Email, true)));
        Assert.False(factory.AccountEmails.Tokens.ContainsKey((account.User.Email, false)));
    }

    [Fact]
    public async Task Verification_GatesBusinessApis_AndConfirmsOnlyMatchingAccountAndPurpose()
    {
        using var app = factory.WithWebHostBuilder(builder => builder.ConfigureAppConfiguration((_, config) =>
            config.AddInMemoryCollection(new Dictionary<string, string?> { ["Auth:RequireConfirmedEmail"] = "true" })));
        using var client = app.CreateClient();
        var account = await Register(client);
        Assert.False(account.User.EmailConfirmed);
        Assert.True(account.User.EmailVerificationRequired);
        client.DefaultRequestHeaders.Authorization = new("Bearer", account.AccessToken);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/workspaces/buyer")).StatusCode);
        Assert.Equal(HttpStatusCode.Accepted, (await Send(client, "resend-verification", new { account.User.Email })).StatusCode);
        var token = factory.AccountEmails.Tokens[(account.User.Email, true)];
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(client, "verify-email", new { email = "missing@example.test", token })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(client, "reset-password", new { account.User.Email, token, password = NewPassword })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await Send(client, "verify-email", new { account.User.Email, token })).StatusCode);
        Assert.True((await client.GetFromJsonAsync<AuthUserResponse>("/api/v1/auth/me"))!.EmailConfirmed);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/workspaces/buyer")).StatusCode);
    }

    [Fact]
    public async Task ResetPassword_RevokesEveryDevice_RejectsReuse_AndAcceptsNewPassword()
    {
        using var first = factory.NewClient();
        using var second = factory.NewClient();
        var account = await Register(first);
        var login = await Send(second, "login", new { account.User.Email, password = Password });
        var other = (await login.Content.ReadFromJsonAsync<AuthResponse>())!;
        await Send(first, "forgot-password", new { account.User.Email });
        var token = factory.AccountEmails.Tokens[(account.User.Email, false)];
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(first, "reset-password", new { account.User.Email, token, password = "weak-password" })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await Send(first, "reset-password", new { account.User.Email, token, password = NewPassword })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(first, "reset-password", new { account.User.Email, token, password = NewPassword })).StatusCode);
        first.DefaultRequestHeaders.Authorization = new("Bearer", account.AccessToken);
        second.DefaultRequestHeaders.Authorization = new("Bearer", other.AccessToken);
        Assert.Equal(HttpStatusCode.Unauthorized, (await first.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await second.GetAsync("/api/v1/auth/me")).StatusCode);
        first.DefaultRequestHeaders.Authorization = null;
        second.DefaultRequestHeaders.Authorization = null;
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(first, "refresh")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(second, "refresh")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(first, "login", new { account.User.Email, password = Password })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Send(first, "login", new { account.User.Email, password = NewPassword })).StatusCode);
    }

    [Fact]
    public async Task Sessions_AreOwned_AndCanBeRevokedIndividuallyOrAllAtOnce()
    {
        using var first = factory.NewClient();
        using var second = factory.NewClient();
        using var stranger = factory.NewClient();
        var account = await Register(first);
        var alien = await Register(stranger);
        var response = await Send(second, "login", new { account.User.Email, password = Password });
        var other = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        first.DefaultRequestHeaders.Authorization = new("Bearer", account.AccessToken);
        second.DefaultRequestHeaders.Authorization = new("Bearer", other.AccessToken);
        stranger.DefaultRequestHeaders.Authorization = new("Bearer", alien.AccessToken);
        var sessions = (await first.GetFromJsonAsync<SessionResponse[]>("/api/v1/auth/sessions"))!;
        Assert.Equal(2, sessions.Length);
        Assert.Single(sessions, x => x.IsCurrent);
        var target = sessions.Single(x => !x.IsCurrent);
        Assert.Equal(HttpStatusCode.NoContent, (await Send(stranger, $"sessions/{target.Id}", method: HttpMethod.Delete)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await second.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await Send(first, $"sessions/{target.Id}", method: HttpMethod.Delete)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await second.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await first.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await Send(first, "sessions", method: HttpMethod.Delete)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await first.GetAsync("/api/v1/auth/me")).StatusCode);
    }

    [Theory]
    [InlineData("forgot-password")]
    [InlineData("resend-verification")]
    public async Task EmailRequests_DoNotDiscloseAccountExistence(string action)
    {
        using var client = factory.NewClient();
        var account = await Register(client);
        var known = await Send(client, action, new { account.User.Email });
        var unknown = await Send(client, action, new { email = "unknown@example.test" });
        Assert.Equal(HttpStatusCode.Accepted, known.StatusCode);
        Assert.Equal(known.StatusCode, unknown.StatusCode);
        Assert.Equal(await known.Content.ReadAsStringAsync(), await unknown.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task ExpiredToken_IsRejected()
    {
        using var client = factory.NewClient();
        var account = await Register(client);
        using var scope = factory.Services.CreateScope();
        var provider = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var user = (await provider.FindByIdAsync(account.User.Id.ToString()))!;
        var options = scope.ServiceProvider.GetRequiredService<Microsoft.Extensions.Options.IOptions<DataProtectionTokenProviderOptions>>().Value;
        var previous = options.TokenLifespan;
        try
        {
            options.TokenLifespan = TimeSpan.FromSeconds(-1);
            var token = await provider.GeneratePasswordResetTokenAsync(user);
            Assert.Equal(HttpStatusCode.BadRequest, (await Send(client, "reset-password", new { account.User.Email, token, password = NewPassword })).StatusCode);
        }
        finally { options.TokenLifespan = previous; }
    }

    [Theory]
    [InlineData("forgot-password")]
    [InlineData("resend-verification")]
    [InlineData("verify-email")]
    [InlineData("reset-password")]
    public async Task AccountMutations_RequireCsrf(string action)
    {
        using var client = factory.NewClient();
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/v1/auth/" + action,
            new { email = "test@example.test", token = "invalid", password = NewPassword })).StatusCode);
    }
}
