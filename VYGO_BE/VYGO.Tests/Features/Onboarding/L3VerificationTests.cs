using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Onboarding.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

[Collection("Authentication")]
public sealed class L3VerificationTests(AuthApiFactory factory)
{
    private const string Password = "Vygo_Test!2026";
    private sealed class Store : IL3EvidenceStore
    {
        public bool ProductionReady { get; set; } = true;
        public ConcurrentDictionary<Guid, byte[]> Files { get; } = new();
        public Task PutAsync(Guid id, byte[] bytes, CancellationToken ct) { Assert.True(Files.TryAdd(id, bytes)); return Task.CompletedTask; }
        public Task<byte[]> ReadAsync(Guid id, CancellationToken ct) => Task.FromResult(Files[id]);
    }
    private sealed class Scanner : IL3EvidenceScanner
    {
        public bool Configured { get; set; } = true;
        public string State { get; set; } = "Clean";
        public Task<string> ScanAsync(byte[] bytes, CancellationToken ct) => Task.FromResult(State);
    }
    private sealed record Account(HttpClient Client, Guid Id);
    private WebApplicationFactory<Program> App(Store? store = null, Scanner? scanner = null) => factory.WithWebHostBuilder(b => {
        b.ConfigureAppConfiguration((_, c) => c.AddInMemoryCollection(new Dictionary<string, string?> { ["L3:PolicyApproved"] = "true" }));
        b.ConfigureServices(s => {
            s.RemoveAll<IL3EvidenceStore>(); s.AddSingleton<IL3EvidenceStore>(store ?? new Store());
            s.RemoveAll<IL3EvidenceScanner>(); s.AddSingleton<IL3EvidenceScanner>(scanner ?? new Scanner());
        });
    });
    private async Task<Account> Register(WebApplicationFactory<Program> app, string? permission = null, bool plainAdmin = false)
    {
        var client = app.CreateClient();
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        var email = $"l3-{Guid.NewGuid():N}@example.test";
        var response = await client.PostAsJsonAsync("/api/v1/auth/register", new { email, password = Password, displayName = "L3 Test", companyName = "L3 Test Company", role = "Seller" });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        if (permission is not null || plainAdmin)
        {
            using var scope = app.Services.CreateScope();
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            var user = (await users.FindByIdAsync(auth.User.Id.ToString()))!;
            Assert.True((await users.AddToRoleAsync(user, "Admin")).Succeeded);
            if (permission is not null) Assert.True((await users.AddClaimAsync(user, new Claim("permission", permission))).Succeeded);
            auth = (await (await client.PostAsJsonAsync("/api/v1/auth/login", new { email, password = Password })).Content.ReadFromJsonAsync<AuthResponse>())!;
        }
        client.DefaultRequestHeaders.Authorization = new("Bearer", auth.AccessToken);
        // CSRF tokens are identity-bound. Fetch a new one after setting the bearer identity.
        csrf = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        client.DefaultRequestHeaders.Remove("X-CSRF-TOKEN"); client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        return new(client, auth.User.Id);
    }
    private async Task Bases(WebApplicationFactory<Program> app, Guid owner)
    {
        using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var profile = new SellerProfile { OwnerUserId = owner, DisplayName = "L3 Integration Seller", Province = "HCM", CreatedAt = DateTimeOffset.UtcNow, UpdatedAt = DateTimeOffset.UtcNow, VerifiedAt = DateTimeOffset.UtcNow, TrustLevel = 2 };
        db.Add(profile);
        var snapshot = "{\"company\":{\"companyName\":\"L3 Integration Seller\",\"taxId\":\"0312345678\",\"address\":\"Vietnam\",\"businessType\":\"limited\"},\"license\":{\"id\":\"test-base-only\"},\"certificates\":[]}";
        db.AddRange(new VerificationCase { OwnerId = owner, SellerProfileId = profile.Id, RequestedLevel = 1, Status = "Approved", SnapshotJson = snapshot, CreatedAt = DateTimeOffset.UtcNow },
            new VerificationCase { OwnerId = owner, SellerProfileId = profile.Id, RequestedLevel = 2, Status = "Approved", SnapshotJson = snapshot, CreatedAt = DateTimeOffset.UtcNow, ValidUntil = DateTimeOffset.UtcNow.AddMonths(3) });
        await db.SaveChangesAsync();
    }
    private static async Task<L3Detail> Act(Account account, L3Detail? current, string action, object? body = null)
    {
        var request = body ?? new { requestKey = Guid.NewGuid(), expectedVersion = current?.Version ?? "" };
        var response = await account.Client.PostAsJsonAsync(current is null ? "/api/v1/verification/l3/applications" : $"/api/v1/verification/l3/applications/{current.Id}/{action}", request);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<L3Detail>())!;
    }
    private static async Task<L3EvidenceResponse> Upload(Account account, L3Detail current, string kind)
    {
        using var body = new MultipartFormDataContent();
        body.Add(new StringContent(kind), "kind");
        body.Add(new ByteArrayContent(Encoding.ASCII.GetBytes("%PDF-1.4\n% L3 test evidence " + kind + "\n%%EOF")), "file", "evidence.pdf");
        var response = await account.Client.PostAsync($"/api/v1/verification/l3/applications/{current.Id}/evidence", body);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<L3EvidenceResponse>())!;
    }
    private async Task<(Account Seller, L3Detail Detail)> Submitted(WebApplicationFactory<Program> app, Account? existingSeller = null, string category = "coffee", string country = "DE")
    {
        var seller = existingSeller ?? await Register(app); if (existingSeller is null) await Bases(app, seller.Id);
        var current = await Act(seller, null, "Create");
        var bol = await Upload(seller, current, "BillOfLading"); var co = await Upload(seller, current, "CertificateOfOrigin");
        var draft = new L3Draft { Category = category, PartnerCompany = "Reference Company", Country = country, ContactName = "Test Contact", ContactRole = "Purchasing Manager",
            ContactEmail = "contact@example.test", TradeReference = "EXPORT-001", TradeDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-10)),
            Scope = "Coffee exports to Germany", Consent = true, BillOfLadingId = bol.Id, CertificateOfOriginId = co.Id };
        current = await Act(seller, current, "Save", new { requestKey = Guid.NewGuid(), expectedVersion = current.Version, draft });
        return (seller, await Act(seller, current, "Submit"));
    }
    private static string Totp(string key)
    {
        const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; var bytes = new List<byte>(); int value = 0, bits = 0;
        foreach (var ch in key) { value = (value << 5) | alphabet.IndexOf(ch); bits += 5; if (bits >= 8) { bits -= 8; bytes.Add((byte)(value >> bits)); } }
        var counter = BitConverter.GetBytes(DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 30); if (BitConverter.IsLittleEndian) Array.Reverse(counter);
        var hash = HMACSHA1.HashData(bytes.ToArray(), counter); var offset = hash[^1] & 15;
        var number = ((hash[offset] & 127) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3];
        return (number % 1_000_000).ToString("D6");
    }
    private static async Task<string[]> EnableMfa(Account admin)
    {
        var setupResponse = await admin.Client.PostAsJsonAsync("/api/v1/auth/l3-mfa/setup", new { password = Password });
        Assert.True(setupResponse.IsSuccessStatusCode, await setupResponse.Content.ReadAsStringAsync());
        var setup = (await setupResponse.Content.ReadFromJsonAsync<L3MfaSetup>())!;
        var enabled = await admin.Client.PostAsJsonAsync("/api/v1/auth/l3-mfa/enable", new { password = Password, code = Totp(setup.Key) });
        Assert.True(enabled.IsSuccessStatusCode, await enabled.Content.ReadAsStringAsync());
        var codes = (await enabled.Content.ReadFromJsonAsync<string[]>())!; Assert.Equal(10, codes.Length);
        return codes;
    }
    private static async Task<L3Detail> Reviewed(Account reviewer, L3Detail submitted)
    {
        await EnableMfa(reviewer);
        var current = await Act(reviewer, submitted, "Claim"); var proof = await Upload(reviewer, current, "ReferenceCheck");
        var review = new L3ReferenceReview { VerifiedCategory = submitted.Draft.Category, VerifiedCountry = submitted.Draft.Country, IndependentSource = "Independent registry source", ContactChannel = "Verified corporate telephone", ConfirmedBy = "Test purchasing director",
            Method = "Direct phone", Findings = "The independent contact confirmed the stated export transaction.", VerifiedScope = "Coffee exports to Germany",
            CheckedOn = DateOnly.FromDateTime(DateTime.UtcNow), EvidenceId = proof.Id, IdentityChecked = true, TradeChecked = true, ScopeChecked = true };
        return await Act(reviewer, current, "Review", new { requestKey = Guid.NewGuid(), expectedVersion = current.Version, review });
    }
    private static object Decision(L3Detail current) => new { requestKey = Guid.NewGuid(), expectedVersion = current.Version, reason = "Verified independent evidence", validUntil = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(20)) };

    [Fact]
    public async Task L3_DifferentScopesCoexist_RenewalAndRevocationAffectOnlyRelatedScope()
    {
        using var app = App(); var (seller, first) = await Submitted(app);
        async Task<L3Detail> Approve(L3Detail submitted) {
            var reviewer = await Register(app, L3SecurityService.Reviewer);
            var reviewed = await Reviewed(reviewer, submitted);
            var approver = await Register(app, L3SecurityService.Approver); await EnableMfa(approver);
            return await Act(approver, reviewed, "Approve", Decision(reviewed));
        }
        var firstGrant = await Approve(first);
        var (_, second) = await Submitted(app, seller, "fruit", "JP");
        var secondGrant = await Approve(second);
        using (var scope = app.Services.CreateScope()) {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            Assert.Equal(2, await db.VerificationCases.CountAsync(x => x.OwnerId == seller.Id && x.RequestedLevel == 3 && x.Status == "Approved"));
            var profile = await db.SellerProfiles.SingleAsync(x => x.OwnerUserId == seller.Id); profile.Status = SellerProfileStatus.Published;
            profile.Categories.Add(new SellerCategory { CategoryCode = "coffee" });
            profile.Categories.Add(new SellerCategory { CategoryCode = "fruit" });
            await db.SaveChangesAsync();
            using var guest = app.CreateClient();
            var report = await guest.GetFromJsonAsync<SupplierTrustReport>($"/api/v1/suppliers/{profile.Id}/trust-report");
            Assert.Equal(2, report!.Checks.Count(x => x.Kind == "TradeReference"));
        }
        var buyer = await Register(app);
        async Task AssertMatch(string category, string country, bool expected) {
            using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var record = await db.OnboardingRecords.SingleOrDefaultAsync(x => x.OwnerId == buyer.Id && x.Role == "Buyer");
            if (record is null) { record = new OnboardingRecord { OwnerId = buyer.Id, Role = "Buyer", Completed = true, UpdatedAt = DateTimeOffset.UtcNow }; db.Add(record); }
            record.DraftJson = JsonSerializer.Serialize(new { profile = new { category, country, destination = country, verificationLevel = "3" } });
            await db.SaveChangesAsync();
            var sellerId = await db.SellerProfiles.Where(x => x.OwnerUserId == seller.Id).Select(x => x.Id).SingleAsync();
            var matches = await scope.ServiceProvider.GetRequiredService<VYGO.Api.Features.Trade.Contracts.ITradeService>().MatchAsync(buyer.Id, default);
            Assert.Equal(expected, matches.Items.Any(x => x.SellerId == sellerId));
        }
        await AssertMatch("coffee", "DE", true); await AssertMatch("coffee", "JP", false);
        await AssertMatch("fruit", "JP", true); await AssertMatch("fruit", "DE", false);
        var (_, renewal) = await Submitted(app, seller); var renewed = await Approve(renewal);
        var original = await seller.Client.GetFromJsonAsync<L3Detail>($"/api/v1/verification/l3/applications/{firstGrant.Id}");
        Assert.Equal("Superseded", original!.State);
        var revoker = await Register(app, L3SecurityService.Approver); await EnableMfa(revoker);
        await Act(revoker, renewed, "Revoke", new { requestKey = Guid.NewGuid(), expectedVersion = renewed.Version, reason = "Withdraw this scope after evidence review" });
        var remaining = await seller.Client.GetFromJsonAsync<L3Detail>($"/api/v1/verification/l3/applications/{secondGrant.Id}");
        Assert.Equal("Approved", remaining!.State);
        using var final = app.Services.CreateScope(); var finalDb = final.ServiceProvider.GetRequiredService<VygoDbContext>();
        var current = await finalDb.SellerProfiles.SingleAsync(x => x.OwnerUserId == seller.Id);
        Assert.Equal(3, current.TrustLevel); Assert.Contains("fruit", current.VerificationScope);
        Assert.Equal(1, await finalDb.VerificationCases.CountAsync(x => x.OwnerId == seller.Id && x.RequestedLevel == 3 && x.Status == "Approved"));
    }

    [Fact]
    public async Task L3_DomesticOrderEvidence_IsOwned_Snapshotted_AndDisputesBlockApproval()
    {
        using var app = App(); var seller = await Register(app); var buyer = await Register(app); await Bases(app, seller.Id);
        Guid orderId;
        using (var scope = app.Services.CreateScope()) {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var profile = await db.SellerProfiles.SingleAsync(x => x.OwnerUserId == seller.Id);
            var rfq = new VYGO.Api.Features.Trade.Models.Rfq { BuyerId = buyer.Id, SellerProfileId = profile.Id, RequestKey = Guid.NewGuid(), CreatedAt = DateTimeOffset.UtcNow, UpdatedAt = DateTimeOffset.UtcNow };
            db.Add(rfq);
            var order = new VYGO.Api.Features.Trade.Models.SalesDocument { OrganizationId = seller.Id, BuyerId = buyer.Id, SellerProfileId = profile.Id,
                RfqId = rfq.Id, Kind = "Order", Number = "L3-DOMESTIC", State = "Closed", Market = "Domestic", Destination = "VN", BuyerName = "Domestic buyer",
                CompletedAt = DateTimeOffset.UtcNow.AddDays(-3), CreatedAt = DateTimeOffset.UtcNow.AddDays(-10), UpdatedAt = DateTimeOffset.UtcNow };
            db.Add(order); await db.SaveChangesAsync(); orderId = order.Id;
        }
        var ownOrders = await seller.Client.GetFromJsonAsync<L3OrderPage>("/api/v1/verification/l3/orders"); Assert.Contains(ownOrders!.Items, x => x.Id == orderId);
        var otherOrders = await buyer.Client.GetFromJsonAsync<L3OrderPage>("/api/v1/verification/l3/orders"); Assert.DoesNotContain(otherOrders!.Items, x => x.Id == orderId);
        var current = await Act(seller, null, "Create");
        var agreement = await Upload(seller, current, "Agreement"); var delivery = await Upload(seller, current, "DeliveryProof");
        var draft = new L3Draft { Category = "rice", Country = "VN", Source = "VYGO", TradeType = "Domestic", OrderId = Guid.NewGuid(),
            PartnerCompany = "Domestic buyer", ContactName = "Buyer contact", ContactRole = "Manager", ContactEmail = "buyer@example.test", TradeReference = "L3-DOMESTIC",
            TradeDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-3)), Scope = "Domestic rice supply", Consent = true, AgreementId = agreement.Id, DeliveryProofId = delivery.Id };
        current = await Act(seller, current, "Save", new { requestKey = Guid.NewGuid(), expectedVersion = current.Version, draft });
        var invalid = await seller.Client.PostAsJsonAsync($"/api/v1/verification/l3/applications/{current.Id}/Submit", new { requestKey = Guid.NewGuid(), expectedVersion = current.Version });
        Assert.Contains("L3_ORDER_INVALID", await invalid.Content.ReadAsStringAsync());
        draft = draft with { OrderId = orderId };
        current = await Act(seller, current, "Save", new { requestKey = Guid.NewGuid(), expectedVersion = current.Version, draft });
        var submitted = await Act(seller, current, "Submit"); Assert.Equal(orderId, submitted.OrderEvidence!.Id);
        var reviewer = await Register(app, L3SecurityService.Reviewer); var reviewed = await Reviewed(reviewer, submitted);
        var approver = await Register(app, L3SecurityService.Approver); await EnableMfa(approver);
        using (var scope = app.Services.CreateScope()) {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.Add(new VYGO.Api.Features.Trade.Models.SalesCase { OrderId = orderId, OpenedBy = buyer.Id, Reason = "Delivery disputed", CreatedAt = DateTimeOffset.UtcNow });
            await db.SaveChangesAsync();
        }
        var blocked = await approver.Client.PostAsJsonAsync($"/api/v1/verification/l3/applications/{reviewed.Id}/Approve", Decision(reviewed));
        Assert.Equal(HttpStatusCode.Conflict, blocked.StatusCode); Assert.Contains("L3_ORDER_ON_HOLD", await blocked.Content.ReadAsStringAsync());
        using (var scope = app.Services.CreateScope()) {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var dispute = await db.Set<VYGO.Api.Features.Trade.Models.SalesCase>().SingleAsync(x => x.OrderId == orderId);
            dispute.State = "Resolved"; dispute.ResolvedAt = DateTimeOffset.UtcNow; await db.SaveChangesAsync();
        }
        var approved = await Act(approver, reviewed, "Approve", Decision(reviewed)); Assert.Equal("Approved", approved.State);
    }

    [Fact]
    public async Task L3_CompleteWorkflow_IndependentApproval_PrivateEvidence_RetryAndRevoke()
    {
        using var app = App(); var (seller, submitted) = await Submitted(app);
        var reviewer = await Register(app, L3SecurityService.Reviewer); var approver = await Register(app, L3SecurityService.Approver);
        var reviewed = await Reviewed(reviewer, submitted); await EnableMfa(approver);
        var payload = Decision(reviewed); var granted = await Act(approver, reviewed, "Approve", payload);
        Assert.Equal("Approved", granted.State);
        var retry = await Act(approver, reviewed, "Approve", payload); Assert.Equal(granted.Id, retry.Id);
        var ownerView = (await seller.Client.GetFromJsonAsync<L3Detail>($"/api/v1/verification/l3/applications/{granted.Id}"))!;
        Assert.Null(ownerView.Review); Assert.DoesNotContain(ownerView.Evidence, x => x.Kind == "ReferenceCheck");
        var reference = granted.Evidence.Single(x => x.Kind == "ReferenceCheck");
        Assert.Equal(HttpStatusCode.NotFound, (await seller.Client.GetAsync($"/api/v1/verification/l3/evidence/{reference.Id}")).StatusCode);
        using (var scope = app.Services.CreateScope()) {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var profile = await db.SellerProfiles.SingleAsync(x => x.OwnerUserId == seller.Id);
            Assert.Equal(3, profile.TrustLevel); Assert.Contains("coffee · DE", profile.VerificationScope);
            profile.Status = SellerProfileStatus.Published;
            await db.SaveChangesAsync();
            Assert.Single(await db.VerificationCases.Where(x => x.OwnerId == seller.Id && x.RequestedLevel == 3).ToArrayAsync());
            var grantId = (await db.Set<L3Application>().SingleAsync(x => x.Id == granted.Id)).GrantCaseId;
            var legacy = await approver.Client.PostAsJsonAsync($"/api/v1/onboarding/admin/verification/{grantId}/decisions", new { action = "Revoke", expectedVersion = "ignored", reason = "Attempt legacy bypass", sourceNotes = "Legacy must not process L3" });
            Assert.Equal(HttpStatusCode.Conflict, legacy.StatusCode);
            await Assert.ThrowsAsync<Microsoft.Data.SqlClient.SqlException>(() => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE L3Events SET Details=N'changed' WHERE ApplicationId={granted.Id}"));
        }
        using var guest = app.CreateClient();
        Guid publicProfileId;
        using (var publicScope = app.Services.CreateScope())
            publicProfileId = await publicScope.ServiceProvider.GetRequiredService<VygoDbContext>().SellerProfiles.Where(x => x.OwnerUserId == seller.Id).Select(x => x.Id).SingleAsync();
        var publicPath = $"/api/v1/suppliers/{publicProfileId}/trust-report";
        var publicResponse = await guest.GetAsync(publicPath);
        Assert.Equal(HttpStatusCode.OK, publicResponse.StatusCode);
        var publicReport = (await publicResponse.Content.ReadFromJsonAsync<SupplierTrustReport>())!;
        var referenceCheck = Assert.Single(publicReport.Checks, x => x.Kind == "TradeReference");
        Assert.Equal("TwoPersonReview", referenceCheck.Method);
        Assert.Contains("Coffee exports to Germany", referenceCheck.Scope);
        Assert.DoesNotContain(publicReport.Checks, x => x.Kind == "LegalIdentity"); // Seeded base has no manual approval record.
        var publicBody = await publicResponse.Content.ReadAsStringAsync();
        Assert.DoesNotContain("contact@example.test", publicBody);
        Assert.DoesNotContain("Test Contact", publicBody);
        Assert.DoesNotContain(reference.Id.ToString(), publicBody);
        var revoked = await Act(approver, granted, "Revoke", new { requestKey = Guid.NewGuid(), expectedVersion = granted.Version, reason = "Reference no longer valid" });
        Assert.Equal("Revoked", revoked.State);
        var afterRevocation = (await guest.GetFromJsonAsync<SupplierTrustReport>(publicPath))!;
        Assert.Equal(2, afterRevocation.Level);
        Assert.DoesNotContain(afterRevocation.Checks, x => x.Kind == "TradeReference");
        using var finalScope = app.Services.CreateScope(); var finalDb = finalScope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(2, (await finalDb.SellerProfiles.SingleAsync(x => x.OwnerUserId == seller.Id)).TrustLevel);
        var decision = await finalDb.VerificationDecisions.SingleAsync(x => x.CaseId == (finalDb.Set<L3Application>().Where(a => a.Id == granted.Id).Select(a => a.GrantCaseId).First()) && x.Action == "Revoke");
        Assert.Equal(2, decision.ResultingLevel);
    }

    [Fact]
    public async Task L3_Ownership_SeparatePermissions_Mfa_AndLegacyBypassAreEnforced()
    {
        using var app = App(); var (seller, submitted) = await Submitted(app);
        var other = await Register(app); var admin = await Register(app, plainAdmin: true); var reviewer = await Register(app, L3SecurityService.Reviewer);
        var path = $"/api/v1/verification/l3/applications/{submitted.Id}";
        Assert.Equal(HttpStatusCode.NotFound, (await other.Client.GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.Client.GetAsync(path)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.Client.GetAsync("/api/v1/verification/l3/applications")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await reviewer.Client.PostAsJsonAsync(path + "/Claim", new { requestKey = Guid.NewGuid(), expectedVersion = submitted.Version })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await seller.Client.PostAsJsonAsync(path + "/Claim", new { requestKey = Guid.NewGuid(), expectedVersion = submitted.Version })).StatusCode);
        await EnableMfa(reviewer); var claimed = await Act(reviewer, submitted, "Claim");
        Assert.Equal(HttpStatusCode.Conflict, (await reviewer.Client.PostAsJsonAsync(path + "/Claim", new { requestKey = Guid.NewGuid(), expectedVersion = submitted.Version })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await seller.Client.PostAsJsonAsync(path + "/Save", new { requestKey = Guid.NewGuid(), expectedVersion = claimed.Version, draft = claimed.Draft })).StatusCode);
    }

    [Fact]
    public async Task L3_Quarantine_HashIntegrity_AndStorageReadinessCannotBeBypassed()
    {
        var scanner = new Scanner { State = "Pending" }; var store = new Store { ProductionReady = false };
        using var app = App(store, scanner); var seller = await Register(app); await Bases(app, seller.Id);
        var current = await Act(seller, null, "Create");
        var file = await Upload(seller, current, "BillOfLading"); Assert.Equal("Pending", file.ScanState);
        Assert.Equal(HttpStatusCode.Conflict, (await seller.Client.GetAsync($"/api/v1/verification/l3/evidence/{file.Id}")).StatusCode);
        scanner.State = "Clean";
        var clean = await seller.Client.PostAsync($"/api/v1/verification/l3/evidence/{file.Id}/rescan", null); Assert.Equal(HttpStatusCode.OK, clean.StatusCode);
        store.Files[file.Id] = Encoding.ASCII.GetBytes("tampered");
        Assert.Equal(HttpStatusCode.Conflict, (await seller.Client.GetAsync($"/api/v1/verification/l3/evidence/{file.Id}")).StatusCode);
        var eligibility = (await seller.Client.GetFromJsonAsync<L3Eligibility>("/api/v1/verification/l3/eligibility"))!;
        Assert.False(eligibility.IssuanceReady); Assert.Contains("L3_PRODUCTION_STORAGE_REQUIRED", eligibility.Blockers);
    }

    [Fact]
    public async Task L3_Revision_PreservesSubmittedSnapshot_AndDoesNotReuseEvidence()
    {
        using var app = App(); var (seller, submitted) = await Submitted(app); var reviewer = await Register(app, L3SecurityService.Reviewer);
        await EnableMfa(reviewer); var claimed = await Act(reviewer, submitted, "Claim");
        var changes = await Act(reviewer, claimed, "RequestChanges", new { requestKey = Guid.NewGuid(), expectedVersion = claimed.Version, reason = "Please provide a clearer bill of lading" });
        var revised = await Act(seller, changes, "Revise");
        Assert.NotEqual(submitted.Id, revised.Id); Assert.Equal(2, revised.Revision); Assert.Null(revised.Draft.BillOfLadingId); Assert.False(revised.Draft.Consent);
        var original = (await seller.Client.GetFromJsonAsync<L3Detail>($"/api/v1/verification/l3/applications/{submitted.Id}"))!;
        Assert.Equal("Superseded", original.State); Assert.Equal(submitted.Draft, original.Draft);
    }

    [Fact]
    public async Task L3_Expiry_InvalidatesGrant_WhenExactL2DependencyIsRevoked()
    {
        using var app = App(); var (seller, submitted) = await Submitted(app);
        var reviewer = await Register(app, L3SecurityService.Reviewer); var approver = await Register(app, L3SecurityService.Approver);
        var reviewed = await Reviewed(reviewer, submitted); await EnableMfa(approver); var granted = await Act(approver, reviewed, "Approve", Decision(reviewed));
        using (var scope = app.Services.CreateScope()) {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var application = await db.Set<L3Application>().SingleAsync(x => x.Id == granted.Id);
            (await db.VerificationCases.SingleAsync(x => x.Id == application.CertificateCaseId)).Status = "Revoked";
            await db.SaveChangesAsync();
        }
        var current = (await seller.Client.GetFromJsonAsync<L3Detail>($"/api/v1/verification/l3/applications/{granted.Id}"))!;
        Assert.Equal("Expired", current.State);
        using var finalScope = app.Services.CreateScope(); var finalDb = finalScope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(1, (await finalDb.SellerProfiles.SingleAsync(x => x.OwnerUserId == seller.Id)).TrustLevel);
    }

    [Fact]
    public async Task L3_Mfa_RecoveryCodesAreSingleUse_AndStepUpIsBoundToSession()
    {
        using var app = App(); var reviewer = await Register(app, L3SecurityService.Reviewer); var codes = await EnableMfa(reviewer);
        var body = new { password = Password, code = codes[0], recoveryCode = true };
        Assert.Equal(HttpStatusCode.OK, (await reviewer.Client.PostAsJsonAsync("/api/v1/auth/l3-mfa/verify", body)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await reviewer.Client.PostAsJsonAsync("/api/v1/auth/l3-mfa/verify", body)).StatusCode);
        Assert.True((await reviewer.Client.GetFromJsonAsync<L3MfaStatus>("/api/v1/auth/l3-mfa"))!.Recent);
        using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        await db.Set<L3MfaSession>().Where(x => x.UserId == reviewer.Id).ExecuteUpdateAsync(x => x.SetProperty(m => m.VerifiedAt, DateTimeOffset.UtcNow.AddMinutes(-11)));
        Assert.False((await reviewer.Client.GetFromJsonAsync<L3MfaStatus>("/api/v1/auth/l3-mfa"))!.Recent);
        var rotation = await reviewer.Client.PostAsJsonAsync("/api/v1/auth/l3-mfa/rotate", new { password = Password, code = codes[1], recoveryCode = true });
        Assert.True(rotation.IsSuccessStatusCode, await rotation.Content.ReadAsStringAsync());
        var setup = (await rotation.Content.ReadFromJsonAsync<L3MfaSetup>())!;
        Assert.False((await reviewer.Client.GetFromJsonAsync<L3MfaStatus>("/api/v1/auth/l3-mfa"))!.Enabled);
        var enabled = await reviewer.Client.PostAsJsonAsync("/api/v1/auth/l3-mfa/enable", new { password = Password, code = Totp(setup.Key) });
        Assert.True(enabled.IsSuccessStatusCode, await enabled.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await reviewer.Client.PostAsJsonAsync("/api/v1/auth/l3-mfa/verify", new { password = Password, code = codes[2], recoveryCode = true })).StatusCode);
    }

    [Fact]
    public async Task L3_ReviewerWithBothPermissions_CannotApproveOwnReview_AndStorageGateBlocksIssuance()
    {
        var store = new Store { ProductionReady = false }; using var app = App(store);
        var (seller, submitted) = await Submitted(app); var reviewer = await Register(app, L3SecurityService.Reviewer);
        using (var scope = app.Services.CreateScope()) {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            Assert.True((await users.AddClaimAsync((await users.FindByIdAsync(reviewer.Id.ToString()))!, new Claim("permission", L3SecurityService.Approver))).Succeeded);
        }
        var reviewed = await Reviewed(reviewer, submitted);
        var self = await reviewer.Client.PostAsJsonAsync($"/api/v1/verification/l3/applications/{reviewed.Id}/Approve", Decision(reviewed));
        Assert.Equal(HttpStatusCode.Conflict, self.StatusCode);
        Assert.Contains("L3_TWO_PERSON_REVIEW_REQUIRED", await self.Content.ReadAsStringAsync());
        var approver = await Register(app, L3SecurityService.Approver); await EnableMfa(approver);
        var gated = await approver.Client.PostAsJsonAsync($"/api/v1/verification/l3/applications/{reviewed.Id}/Approve", Decision(reviewed));
        Assert.Equal(HttpStatusCode.Conflict, gated.StatusCode); Assert.Contains("L3_ISSUANCE_NOT_READY", await gated.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task L3_ConcurrentApprovals_OnlyOneGrant_AndPayloadCannotReuseRequestKey()
    {
        using var app = App(); var (seller, submitted) = await Submitted(app);
        var reviewer = await Register(app, L3SecurityService.Reviewer); var approver = await Register(app, L3SecurityService.Approver);
        var reviewed = await Reviewed(reviewer, submitted); await EnableMfa(approver);
        var path = $"/api/v1/verification/l3/applications/{reviewed.Id}/Approve";
        var responses = await Task.WhenAll(approver.Client.PostAsJsonAsync(path, Decision(reviewed)), approver.Client.PostAsJsonAsync(path, Decision(reviewed)));
        Assert.Single(responses, x => x.StatusCode == HttpStatusCode.OK); Assert.Single(responses, x => x.StatusCode == HttpStatusCode.Conflict);
        using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(1, await db.VerificationCases.CountAsync(x => x.OwnerId == seller.Id && x.RequestedLevel == 3));
        var command = await db.Set<L3Command>().FirstAsync(x => x.ActorId == approver.Id);
        var reused = await approver.Client.PostAsJsonAsync(path, new { requestKey = command.RequestKey, expectedVersion = reviewed.Version, reason = "Different payload is forbidden", validUntil = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(25)) });
        Assert.Equal(HttpStatusCode.Conflict, reused.StatusCode); Assert.Contains("L3_REQUEST_KEY_REUSED", await reused.Content.ReadAsStringAsync());
    }
}
