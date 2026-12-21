using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

[Collection("Authentication")]
public sealed class OnboardingTests(AuthApiFactory factory)
{
    private async Task<(HttpClient Client, Guid Owner)> Account(string role = "Seller")
    {
        var client = factory.NewClient();
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        var email = $"{Guid.NewGuid():N}@onboarding.test";
        var response = await client.PostAsJsonAsync(
            "/api/v1/auth/register",
            new
            {
                displayName = "Onboarding Test",
                companyName = "Onboarding Test Company",
                email,
                password = "Vygo_Test!2026",
                role = role == "Admin" ? "Seller" : role,
            }
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var session = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        if (role == "Admin")
        {
            using var scope = factory.Services.CreateScope();
            var manager = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            Assert.True(
                (
                    await manager.AddToRoleAsync((await manager.FindByIdAsync(session.User.Id.ToString()))!, "Admin")
                ).Succeeded
            );
            session = (
                await (
                    await client.PostAsJsonAsync("/api/v1/auth/login", new { email, password = "Vygo_Test!2026" })
                ).Content.ReadFromJsonAsync<AuthResponse>()
            )!;
        }
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        return (client, session.User.Id);
    }

    private static object Seller(
        object? license = null,
        string level = "0",
        object[]? certs = null,
        string company = "Onboarding Test Company",
        string taxId = "0312345678"
    ) =>
        new
        {
            company = new
            {
                companyName = company,
                taxId,
                businessType = "limited",
                foundedYear = "2020",
                province = "Ho Chi Minh City",
                address = "Test address, Vietnam",
                website = "",
                contactEmail = "contact@onboarding.test",
            },
            products = new[]
            {
                new
                {
                    id = "product-1",
                    name = "Test rice",
                    category = "rice",
                    moq = "1",
                    capacity = "10",
                    primary = true,
                    description = "Test supply",
                    markets = new[] { "VN" },
                    packaging = "25kg",
                    image = (object?)null,
                },
            },
            license,
            requestedLevel = level,
            certificates = certs ?? [],
            declaration = license != null,
            puc = "",
            phc = "",
            step = 3,
            completed = false,
        };

    private static object Buyer() =>
        new
        {
            profile = new
            {
                companyName = "Buyer Test Company",
                country = "VN",
                contactName = "Test Buyer",
                contactEmail = "buyer@onboarding.test",
                category = "rice",
                quantity = "5",
                unit = "tons",
                frequency = "monthly",
                verificationLevel = "1",
                website = "",
            },
            step = 3,
        };

    private async Task<AttachmentResponse> Upload(HttpClient client, string suffix = "")
    {
        using var body = new MultipartFormDataContent();
        var content = new ByteArrayContent(
            Encoding.ASCII.GetBytes("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%" + suffix + "\n%%EOF")
        );
        content.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        body.Add(content, "file", "legal.pdf");
        var response = await client.PostAsync("/api/v1/onboarding/files", body);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<AttachmentResponse>())!;
    }

    private static async Task<CompletionResponse> Complete(
        HttpClient client,
        object draft,
        string role = "Seller",
        string? version = null
    )
    {
        var response = await client.PostAsJsonAsync(
            $"/api/v1/onboarding/{role}/complete",
            new
            {
                draft,
                confirmed = true,
                expectedVersion = version,
            }
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<CompletionResponse>())!;
    }

    [Fact]
    public async Task VerificationSources_AdminCanManageDomains_ChangesApplyImmediately()
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, adminId) = await Account("Admin");
        using var adminDispose = admin;
        const string endpoint = "/api/v1/admin/verification-sources";
        Assert.Equal(HttpStatusCode.Forbidden, (await seller.GetAsync(endpoint)).StatusCode);
        var host = $"issuer-{Guid.NewGuid():N}.example";
        var payload = new
        {
            name = "Issuer test",
            enabled = true,
            expectedVersion = (string?)null,
        };
        Assert.Equal(HttpStatusCode.Forbidden, (await seller.PutAsJsonAsync($"{endpoint}/{host}", payload)).StatusCode);
        var response = await admin.PutAsJsonAsync($"{endpoint}/{host.ToUpperInvariant()}", payload);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var source = (await response.Content.ReadFromJsonAsync<VerificationSourceResponse>())!;
        Assert.Equal(host, source.Host);
        Assert.True(source.Enabled);
        Assert.NotNull(source.Version);
        using var scope = factory.Services.CreateScope();
        var service = scope.ServiceProvider.GetRequiredService<IVerificationSourceService>();
        Assert.True(await service.AllowedAsync("VietGAP", $"https://{host}/record/1", default));
        Assert.False(await service.AllowedAsync("VietGAP", $"https://{host}.attacker.example/record/1", default));
        Assert.False(await service.AllowedAsync("VietGAP", $"http://{host}/record/1", default));
        var listing = (await admin.GetFromJsonAsync<VerificationSourceResponse[]>(endpoint))!;
        Assert.Contains(listing, entry => entry.Host == host && entry.Enabled);
        var disabled = await admin.PutAsJsonAsync(
            $"{endpoint}/{host}",
            new
            {
                name = "Issuer renamed",
                enabled = false,
                expectedVersion = source.Version,
            }
        );
        Assert.Equal(HttpStatusCode.OK, disabled.StatusCode);
        Assert.False(await service.AllowedAsync("VietGAP", $"https://{host}/record/1", default));
        Assert.Equal(
            HttpStatusCode.Conflict,
            (
                await admin.PutAsJsonAsync(
                    $"{endpoint}/{host}",
                    new
                    {
                        name = "Stale update",
                        enabled = true,
                        expectedVersion = source.Version,
                    }
                )
            ).StatusCode
        );
        var current = (await disabled.Content.ReadFromJsonAsync<VerificationSourceResponse>())!;
        Assert.Equal(
            HttpStatusCode.OK,
            (
                await admin.PutAsJsonAsync(
                    $"{endpoint}/{host}",
                    new
                    {
                        name = current.Name,
                        enabled = true,
                        expectedVersion = current.Version,
                    }
                )
            ).StatusCode
        );
        Assert.True(await service.AllowedAsync("VietGAP", $"https://{host}/other-record", default));
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(
            adminId,
            (await db.VerificationSources.AsNoTracking().SingleAsync(entry => entry.Host == host)).UpdatedBy
        );
    }

    [Theory]
    [InlineData("https://issuer.example")]
    [InlineData("issuer.example/path")]
    [InlineData("127.0.0.1")]
    [InlineData("issuer.example@attacker.example")]
    public async Task VerificationSources_RejectInvalidDomains(string host)
    {
        var (admin, _) = await Account("Admin");
        using var dispose = admin;
        var response = await admin.PutAsJsonAsync(
            "/api/v1/admin/verification-sources/" + Uri.EscapeDataString(host),
            new { name = "Invalid domain", enabled = true }
        );
        Assert.False(response.IsSuccessStatusCode);
    }

    [Fact]
    public async Task VerificationSources_DisablingBuiltInOverridesDefaults_WithoutExpandingCertificateTypes()
    {
        var (admin, _) = await Account("Admin");
        using var dispose = admin;
        const string host = "prod.osapiens.cloud";
        const string endpoint = "/api/v1/admin/verification-sources/" + host;
        using var scope = factory.Services.CreateScope();
        var service = scope.ServiceProvider.GetRequiredService<IVerificationSourceService>();
        Assert.True(await service.AllowedAsync("GLOBALG.A.P.", $"https://{host}/record", default));
        var response = await admin.PutAsJsonAsync(endpoint, new { name = "GLOBALG.A.P.", enabled = false });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var disabled = (await response.Content.ReadFromJsonAsync<VerificationSourceResponse>())!;
        Assert.False(await service.AllowedAsync("GLOBALG.A.P.", $"https://{host}/record", default));
        Assert.Equal(
            HttpStatusCode.OK,
            (
                await admin.PutAsJsonAsync(
                    endpoint,
                    new
                    {
                        name = disabled.Name,
                        enabled = true,
                        expectedVersion = disabled.Version,
                    }
                )
            ).StatusCode
        );
        Assert.True(await service.AllowedAsync("GLOBALG.A.P.", $"https://{host}/record", default));
        Assert.False(await service.AllowedAsync("VietGAP", $"https://{host}/record", default));
    }

    [Fact]
    public async Task VerificationSources_CertificateReviewUsesManagedDomainAndRejectsDisabledSource()
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var original = await Upload(seller);
        var done = await Complete(seller, Seller(original, "2", Certificate(original)));
        var evidence = await Upload(admin, "managed issuer source evidence");
        var host = $"certificate-issuer-{Guid.NewGuid():N}.example";
        var endpoint = "/api/v1/admin/verification-sources/" + host;
        var created = await admin.PutAsJsonAsync(endpoint, new { name = "Managed certification body", enabled = true });
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
        var source = (await created.Content.ReadFromJsonAsync<VerificationSourceResponse>())!;
        var reviewed = await VerifyCertificate(
            admin,
            done.Verification!,
            SourceReview(done.Verification!, evidence, source: $"https://{host}/certificate/1")
        );
        Assert.Equal(
            HttpStatusCode.OK,
            (
                await admin.PutAsJsonAsync(
                    endpoint,
                    new
                    {
                        name = source.Name,
                        enabled = false,
                        expectedVersion = source.Version,
                    }
                )
            ).StatusCode
        );
        var rejected = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{reviewed.Id}/certificates",
            SourceReview(reviewed, evidence, source: $"https://{host}/certificate/1")
        );
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        Assert.Equal(
            "CERTIFICATE_SOURCE_INVALID",
            (await rejected.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );
    }

    [Fact]
    public async Task CertificateOcr_ReextractsCompanyFromPreviouslyCachedText()
    {
        var (client, _) = await Account();
        using var dispose = client;
        var file = await Upload(client, "cached certificate company regression");
        var storage = factory.Services.GetRequiredService<IConfiguration>()["Documents:StoragePath"]!;
        var attachmentId = Guid.Parse(file.Id.Split('/').Last());
        var path = Path.Combine(storage, attachmentId.ToString("N"));
        var hash = Convert.ToHexString(SHA256.HashData(await File.ReadAllBytesAsync(path)));
        var checkedAt = DateTimeOffset.UtcNow.AddDays(-1);
        var cached = new CertificateOcrReport(
            "Read",
            hash,
            checkedAt,
            new Dictionary<string, string> { ["number"] = "LV-VTG-2026-00841" },
            "Số chứng nhận: LV-VTG-2026-00841\nTén doanh nghiép:\n\nCONG TY CP TAP DOAN LOC TROI\nĐịa chỉ: An Giang\nNgày cấp: Ngày hết hạn:\n\n15/10/2026 14/10/2028"
        );
        await File.WriteAllTextAsync(path + ".certificate-ocr.v1.json", JsonSerializer.Serialize(cached));
        var response = await client.PostAsync($"/api/v1/onboarding/files/{attachmentId}/certificate-ocr", null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var report = (await response.Content.ReadFromJsonAsync<CertificateOcrReport>())!;
        Assert.Equal("CONG TY CP TAP DOAN LOC TROI", report.Fields["companyName"]);
        Assert.Equal("LV-VTG-2026-00841", report.Fields["number"]);
        Assert.Equal("2028-10-14", report.Fields["expiry"]);
        Assert.Equal(checkedAt, report.CheckedAt);
        Assert.Equal(hash, report.FileSha256);
    }

    [Fact]
    public async Task Buyer_MultipleCategories_RoundTrip()
    {
        var (client, _) = await Account("Buyer");
        using var dispose = client;
        var draft = JsonSerializer.SerializeToNode(Buyer())!;
        draft["profile"]!["categories"] = new JsonArray("rice", "cashew");
        await Complete(client, draft, "Buyer");
        var record = Assert.Single((await client.GetFromJsonAsync<OnboardingResponse[]>("/api/v1/onboarding"))!);
        Assert.Equal(
            new[] { "rice", "cashew" },
            record
                .Draft.GetProperty("profile")
                .GetProperty("categories")
                .EnumerateArray()
                .Select(value => value.GetString())
        );
    }

    [Theory]
    [InlineData("[]")]
    [InlineData("[\"rice\",\"unknown\"]")]
    [InlineData("[\"rice\",\"rice\"]")]
    [InlineData("[\"rice\",123]")]
    [InlineData("\"rice\"")]
    [InlineData("null")]
    public async Task Buyer_InvalidCategorySelections_RejectCompletion(string categories)
    {
        var (client, _) = await Account("Buyer");
        using var dispose = client;
        var draft = JsonSerializer.SerializeToNode(Buyer())!;
        draft["profile"]!["categories"] = JsonNode.Parse(categories);
        var response = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Buyer/complete",
            new { draft, confirmed = true }
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Buyer_PurchasingDetails_RoundTrip_Validate_AndStayPrivate()
    {
        var (client, _) = await Account("Buyer");
        using var dispose = client;
        var draft = JsonSerializer.SerializeToNode(Buyer())!;
        var profile = draft["profile"]!;
        profile["taxId"] = "VN-TEST-01";
        profile["currency"] = "EUR";
        profile["deliveryAddress"] = "Warehouse 1, Hamburg";
        profile["paymentTerms"] = "To be agreed";
        profile["sampleRequirements"] = "Confirm sample cost first";
        var saved = await Complete(client, draft, "Buyer");
        using var second = factory.NewClient();
        second.DefaultRequestHeaders.Authorization = client.DefaultRequestHeaders.Authorization;
        var record = Assert.Single((await second.GetFromJsonAsync<OnboardingResponse[]>("/api/v1/onboarding"))!);
        Assert.Equal("EUR", record.Draft.GetProperty("profile").GetProperty("currency").GetString());
        Assert.Equal(
            "Warehouse 1, Hamburg",
            record.Draft.GetProperty("profile").GetProperty("deliveryAddress").GetString()
        );
        var (other, _) = await Account("Buyer");
        using var otherDispose = other;
        Assert.Empty((await other.GetFromJsonAsync<OnboardingResponse[]>("/api/v1/onboarding"))!);
        profile["currency"] = "unsupported";
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await client.PostAsJsonAsync(
                    "/api/v1/onboarding/Buyer/complete",
                    new
                    {
                        draft,
                        confirmed = true,
                        expectedVersion = saved.Onboarding.Version,
                    }
                )
            ).StatusCode
        );
        profile["currency"] = "EUR";
        profile["deliveryAddress"] = new string('x', 201);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await client.PostAsJsonAsync(
                    "/api/v1/onboarding/Buyer/complete",
                    new
                    {
                        draft,
                        confirmed = true,
                        expectedVersion = saved.Onboarding.Version,
                    }
                )
            ).StatusCode
        );
    }

    [Theory]
    [InlineData("", "", true)]
    [InlineData("5", "", true)]
    [InlineData("", "monthly", true)]
    [InlineData("0", "", false)]
    [InlineData("-1", "", false)]
    [InlineData("1000000001", "", false)]
    [InlineData("", "invalid", false)]
    public async Task Buyer_QuantityAndFrequencyAreOptional_ButValidateWhenProvided(
        string quantity,
        string frequency,
        bool valid
    )
    {
        var (client, _) = await Account("Buyer");
        using var dispose = client;
        var draft = JsonSerializer.SerializeToNode(Buyer())!;
        draft["profile"]!["quantity"] = quantity;
        draft["profile"]!["frequency"] = frequency;
        var response = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Buyer/complete",
            new { draft, confirmed = true }
        );
        Assert.Equal(valid ? HttpStatusCode.OK : HttpStatusCode.BadRequest, response.StatusCode);
        if (valid)
        {
            var result = (await response.Content.ReadFromJsonAsync<CompletionResponse>())!;
            Assert.True(result.Onboarding.Completed);
            Assert.Equal(quantity, result.Onboarding.Draft.GetProperty("profile").GetProperty("quantity").GetString());
            Assert.Equal(
                frequency,
                result.Onboarding.Draft.GetProperty("profile").GetProperty("frequency").GetString()
            );
        }
    }

    [Fact]
    public async Task Buyer_PersistsAcrossClients_AndCannotGrantSellerTrust()
    {
        var (client, _) = await Account("Buyer");
        using var dispose = client;
        var saved = await Complete(client, Buyer(), "Buyer");
        Assert.True(saved.Onboarding.Completed);
        Assert.Equal(0, saved.TrustLevel);
        Assert.Null(saved.Verification);
        using var second = factory.NewClient();
        second.DefaultRequestHeaders.Authorization = client.DefaultRequestHeaders.Authorization;
        var records = (await second.GetFromJsonAsync<OnboardingResponse[]>("/api/v1/onboarding"))!;
        Assert.Equal("Buyer", Assert.Single(records).Role);
        Assert.True(records[0].Completed);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (
                await client.PostAsJsonAsync(
                    "/api/v1/onboarding/Seller/complete",
                    new { draft = Seller(), confirmed = true }
                )
            ).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await client.GetAsync("/api/v1/onboarding/admin/verification")).StatusCode
        );
    }

    [Fact]
    public async Task Drafts_DoNotGrantTrust_AndStaleWritesAreRejected()
    {
        var (client, _) = await Account();
        using var dispose = client;
        var file = await Upload(client);
        var response = await client.PutAsJsonAsync("/api/v1/onboarding/Seller", new { draft = Seller(file, "1") });
        var saved = (await response.Content.ReadFromJsonAsync<OnboardingResponse>())!;
        Assert.False(saved.Completed);
        Assert.Empty((await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (
                await client.PutAsJsonAsync(
                    "/api/v1/onboarding/Seller",
                    new { draft = Seller(), expectedVersion = "stale" }
                )
            ).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.OK,
            (
                await client.PutAsJsonAsync(
                    "/api/v1/onboarding/Seller",
                    new { draft = Seller(), expectedVersion = saved.Version }
                )
            ).StatusCode
        );
    }

    [Fact]
    public async Task Seller_CanFinishL0_WithoutDocuments_AndStaysPrivate()
    {
        var (client, _) = await Account();
        using var dispose = client;
        var done = await Complete(client, Seller());
        Assert.Equal(0, done.TrustLevel);
        Assert.Null(done.Verification);
        var own = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!;
        Assert.Equal("Draft", own.Status);
        using var guest = factory.NewClient();
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync($"/api/v1/suppliers/{own.Profile.Id}")).StatusCode);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Seller_CanFinishWithoutProducts(bool includeEmptyList)
    {
        var (client, _) = await Account();
        using var dispose = client;
        var draft = JsonSerializer.SerializeToNode(Seller())!.AsObject();
        draft.Remove("products");
        if (includeEmptyList)
            draft["products"] = new JsonArray();

        var done = await Complete(client, draft);

        Assert.True(done.Onboarding.Completed);
        Assert.Equal(0, done.TrustLevel);
        var own = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!;
        Assert.Equal("Draft", own.Status);
        Assert.Empty(own.Profile.Categories);
    }

    [Fact]
    public async Task L1_AwaitsAdminApproval_OnceOnly_AndRequiresAnOwnedRealFile()
    {
        var (client, owner) = await Account();
        using var dispose = client;
        var missingFile = new AttachmentResponse($"{owner}/{Guid.NewGuid()}", "missing.pdf", 100, "application/pdf");
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await client.PostAsJsonAsync(
                    "/api/v1/onboarding/Seller/complete",
                    new { draft = Seller(missingFile, "1"), confirmed = true }
                )
            ).StatusCode
        );
        var file = await Upload(client);
        var done = await Complete(client, Seller(file, "1"));
        Assert.True(done.Onboarding.Completed);
        Assert.Equal(0, done.TrustLevel);
        Assert.Equal("Submitted", done.Verification!.Status);
        Assert.Empty(done.Verification.Decisions);
        var profile = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!.Profile;
        Assert.Equal(0, profile.TrustLevel);
        Assert.Null(profile.VerifiedAt);
        var repeated = await Complete(client, Seller(file, "1"), version: done.Onboarding.Version);
        Assert.Equal(done.Verification.Id, repeated.Verification!.Id);
        Assert.Single((await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!);
        var (other, _) = await Account();
        using var otherDispose = other;
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await other.PostAsJsonAsync(
                    "/api/v1/onboarding/Seller/complete",
                    new { draft = Seller(file, "1"), confirmed = true }
                )
            ).StatusCode
        );
        var id = file.Id.Split('/').Last();
        Assert.Equal(HttpStatusCode.NotFound, (await other.GetAsync($"/api/v1/onboarding/files/{id}")).StatusCode);
        using var guest = factory.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await guest.GetAsync($"/api/v1/onboarding/files/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/onboarding/files/{id}")).StatusCode);
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var queued = (
            await admin.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/admin/verification")
        )!.Single(c => c.Id == done.Verification.Id);
        var endpoint = $"/api/v1/onboarding/admin/verification/{queued.Id}/decisions";
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await client.PostAsJsonAsync(endpoint, Review(queued, "Approve"))).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await admin.PostAsJsonAsync(endpoint, Review(queued, "Approve", false))).StatusCode
        );
        var noSource = JsonSerializer.SerializeToNode(Review(queued, "Approve"))!;
        noSource["sourceNotes"] = "";
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(endpoint, noSource)).StatusCode);
        var approved = await ApproveBasic(admin, client);
        Assert.Equal("Approved", approved.Status);
        var decision = Assert.Single(approved.Decisions);
        Assert.Equal("Admin", decision.ActorType);
        Assert.Equal(0, decision.PreviousLevel);
        Assert.Equal(1, decision.ResultingLevel);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await admin.PostAsJsonAsync(endpoint, Review(queued, "Reject"))).StatusCode
        );
        var afterApproval = await Complete(client, Seller(file, "1"), version: repeated.Onboarding.Version);
        Assert.Equal(1, afterApproval.TrustLevel);
        Assert.Equal(approved.Id, afterApproval.Verification!.Id);
        Assert.Single((await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!);
    }

    [Theory]
    [InlineData("RequestChanges", "Superseded")]
    [InlineData("Reject", "Rejected")]
    public async Task L1_ChangesOrRejection_KeepL0_AndResubmissionRequiresAnotherReview(string action, string oldStatus)
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var file = await Upload(seller);
        var first = await Complete(seller, Seller(file, "1"));
        var endpoint = $"/api/v1/onboarding/admin/verification/{first.Verification!.Id}/decisions";
        var decisionResponse = await admin.PostAsJsonAsync(endpoint, Review(first.Verification, action));
        Assert.Equal(HttpStatusCode.OK, decisionResponse.StatusCode);
        var decided = (await decisionResponse.Content.ReadFromJsonAsync<VerificationResponse>())!;
        Assert.Equal(0, decided.Decisions.Last().ResultingLevel);
        var next = await Complete(seller, Seller(file, "1"), version: first.Onboarding.Version);
        Assert.Equal(0, next.TrustLevel);
        Assert.Equal("Submitted", next.Verification!.Status);
        Assert.NotEqual(first.Verification.Id, next.Verification.Id);
        var cases = (await seller.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!;
        Assert.Equal(oldStatus, cases.Single(c => c.Id == first.Verification.Id).Status);
        Assert.Single(cases.Single(c => c.Id == first.Verification.Id).Decisions);
        Assert.Equal(next.Verification.Id, (await ApproveBasic(admin, seller)).Id);
    }

    [Fact]
    public async Task L1_ReplacementSupersedesPendingCase_AndAdminCannotReviewOwnSubmission()
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var first = await Complete(seller, Seller(await Upload(seller), "1"));
        var next = await Complete(
            seller,
            Seller(await Upload(seller, "replacement"), "1"),
            version: first.Onboarding.Version
        );
        Assert.Equal(0, next.TrustLevel);
        var cases = (await seller.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!;
        var replaced = cases.Single(c => c.Id == first.Verification!.Id);
        Assert.Equal("Superseded", replaced.Status);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await admin.PostAsJsonAsync(
                    $"/api/v1/onboarding/admin/verification/{replaced.Id}/decisions",
                    Review(replaced, "Approve")
                )
            ).StatusCode
        );
        var own = (await Complete(admin, Seller(await Upload(admin), "1"))).Verification!;
        var self = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{own.Id}/decisions",
            Review(own, "Approve")
        );
        Assert.Equal(HttpStatusCode.BadRequest, self.StatusCode);
        Assert.Equal(
            "SELF_REVIEW_FORBIDDEN",
            (await self.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );
        await ApproveBasic(admin, seller);
    }

    [Fact]
    public async Task L1_AdminApprovalChecksOriginalIntegrity()
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var file = await Upload(seller);
        var c = (await Complete(seller, Seller(file, "1"))).Verification!;
        using (var scope = factory.Services.CreateScope())
        {
            var config = scope.ServiceProvider.GetRequiredService<Microsoft.Extensions.Configuration.IConfiguration>();
            var root = config["Documents:StoragePath"]!;
            await File.WriteAllTextAsync(
                Path.Combine(root, Guid.Parse(file.Id.Split('/').Last()).ToString("N")),
                "%PDF-1.4 tampered original %%EOF"
            );
        }
        var response = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{c.Id}/decisions",
            Review(c, "Approve")
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(
            "FILE_INTEGRITY_FAILED",
            (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );
        Assert.Equal(
            0,
            (await seller.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!.Profile.TrustLevel
        );
        Assert.Equal(
            "Submitted",
            Assert
                .Single((await seller.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!)
                .Status
        );
    }

    [Fact]
    public async Task L2_CannotUseL1ApprovalForDifferentLegalEvidence()
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var first = await Complete(seller, Seller(await Upload(seller), "1"));
        await ApproveBasic(admin, seller);
        var replacement = await Upload(seller, "replacement legal document");
        var next = await Complete(
            seller,
            Seller(replacement, "2", Certificate(replacement)),
            version: first.Onboarding.Version
        );
        Assert.Equal(1, next.TrustLevel);
        var evidence = await Upload(admin, "official source evidence");
        var reviewed = await VerifyCertificate(admin, next.Verification!, SourceReview(next.Verification!, evidence));
        var endpoint = $"/api/v1/onboarding/admin/verification/{reviewed.Id}/decisions";
        var blocked = await admin.PostAsJsonAsync(endpoint, Review(reviewed, "Approve"));
        Assert.Equal(HttpStatusCode.BadRequest, blocked.StatusCode);
        Assert.Equal(
            "BASIC_VERIFICATION_REQUIRED",
            (await blocked.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );
        await ApproveBasic(admin, seller);
        Assert.Equal(
            HttpStatusCode.OK,
            (await admin.PostAsJsonAsync(endpoint, Review(reviewed, "Approve"))).StatusCode
        );
        Assert.Equal(
            2,
            (await seller.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!.Profile.TrustLevel
        );
    }

    [Fact]
    public async Task BusinessCheck_AcceptsDeclaredIdentity_AndValidatesItsLengths()
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var file = await Upload(seller);
        var endpoint = $"/api/v1/onboarding/files/{file.Id.Split('/').Last()}/business-check";
        var response = await seller.PostAsJsonAsync(
            endpoint,
            new
            {
                taxId = "0312345678",
                companyName = "Onboarding Test Company",
                address = "Test address, Vietnam",
            }
        );
        Assert.True(
            response.IsSuccessStatusCode,
            $"Business check failed: {response.StatusCode}; {await response.Content.ReadAsStringAsync()}"
        );
        var report = (await response.Content.ReadFromJsonAsync<BusinessDocumentCheck>())!;
        Assert.NotNull(report.Identity);
        Assert.Equal(3, report.Identity.Fields.Count);
        var invalid = await seller.PostAsJsonAsync(
            endpoint,
            new
            {
                taxId = new string('1', 31),
                companyName = "Test Company",
                address = "Test address",
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        Assert.Equal(
            "VALIDATION_FAILED",
            (await invalid.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );
        using var extraction = await seller.PostAsync(endpoint + "?extractOnly=true", null);
        Assert.Equal(HttpStatusCode.OK, extraction.StatusCode);
        var extracted = (await extraction.Content.ReadFromJsonAsync<BusinessDocumentCheck>())!;
        Assert.Null(extracted.Identity);
        Assert.Empty(extracted.Fields);
    }

    [Theory]
    [InlineData(BusinessDocumentCheck.NotRegistrationDocument)]
    [InlineData("Matched")]
    [InlineData("Unreadable")]
    public async Task OcrReportsDoNotBlockSubmissionOrReplaceTheAdminChecklist(string status)
    {
        using var seller = (await Account()).Client;
        using var admin = (await Account("Admin")).Client;
        var license = await Upload(seller);
        var id = Guid.Parse(license.Id.Split('/').Last());
        var configuration = factory.Services.GetRequiredService<IConfiguration>();
        using var scope = factory.Services.CreateScope();
        var ai = scope.ServiceProvider.GetService<IBusinessDocumentAi>();
        var reportPath = Path.Combine(configuration["Documents:StoragePath"]!, id.ToString("N"))
            + (ai?.Enabled == true ? ".business-check.v7.ai.json" : ".business-check.v5.json");

        var registered = new BusinessIdentity("1602129605", "Registration Test Company", "Test address, Vietnam");
        BusinessFieldComparison[] fields =
        [
            new("taxId", registered.TaxId, registered.TaxId, true),
            new("companyName", registered.CompanyName, registered.CompanyName, true),
            new("address", registered.Address, registered.Address, true),
        ];
        await File.WriteAllTextAsync(reportPath, JsonSerializer.Serialize(new BusinessDocumentCheck(
            status, registered.TaxId, status == "Matched" ? 100 : null, DateTimeOffset.UtcNow, null,
            status == "Matched" ? fields : [], registered
        )));
        var submission = await Complete(seller, Seller(license, "1"));
        var pending = submission.Verification!;
        Assert.Equal("Submitted", pending.Status);
        Assert.Equal(0, submission.TrustLevel);
        var endpoint = $"/api/v1/onboarding/admin/verification/{pending.Id}/decisions";
        using var incomplete = await admin.PostAsJsonAsync(endpoint, Review(pending, "Approve", checks: false));
        Assert.Equal(HttpStatusCode.BadRequest, incomplete.StatusCode);
        Assert.Equal("REVIEW_CHECKLIST_REQUIRED", (await incomplete.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString());
        using var approval = await admin.PostAsJsonAsync(endpoint, Review(pending, "Approve"));
        Assert.Equal(HttpStatusCode.OK, approval.StatusCode);
        Assert.Equal(1, (await seller.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!.Profile.TrustLevel);
    }

    [Fact]
    public async Task Upload_RejectsEmptyAndDisguisedDocuments()
    {
        var (client, _) = await Account();
        using var dispose = client;
        foreach (
            var data in new[] { Array.Empty<byte>(), Encoding.UTF8.GetBytes("This is HTML pretending to be a PDF") }
        )
        {
            using var body = new MultipartFormDataContent();
            var bytes = new ByteArrayContent(data);
            bytes.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
            body.Add(bytes, "file", "test.pdf");
            Assert.Equal(
                HttpStatusCode.BadRequest,
                (await client.PostAsync("/api/v1/onboarding/files", body)).StatusCode
            );
        }
    }

    [Fact]
    public async Task Buyer_RequiresConfirmationAndValidContact_AndAllowsNoMinimumLevel()
    {
        var (client, _) = await Account("Buyer");
        using var dispose = client;
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await client.PostAsJsonAsync(
                    "/api/v1/onboarding/Buyer/complete",
                    new { draft = Buyer(), confirmed = false }
                )
            ).StatusCode
        );
        var draft = JsonSerializer.SerializeToNode(Buyer())!;
        draft["profile"]!["contactEmail"] = "invalid";
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await client.PostAsJsonAsync("/api/v1/onboarding/Buyer/complete", new { draft, confirmed = true })
            ).StatusCode
        );
        draft["profile"]!["contactEmail"] = "valid@example.test";
        draft["profile"]!["verificationLevel"] = "0";
        Assert.True((await Complete(client, draft, "Buyer")).Onboarding.Completed);
    }

    [Fact]
    public async Task Farmer_CanFinishWithoutTaxId_AndCannotUseUndefinedL1Policy()
    {
        var (client, _) = await Account();
        using var dispose = client;
        var draft = JsonSerializer.SerializeToNode(Seller())!;
        draft["company"]!["businessType"] = "farmer";
        draft["company"]!["taxId"] = "";
        var first = await Complete(client, draft);
        Assert.Equal(0, first.TrustLevel);
        draft["license"] = JsonSerializer.SerializeToNode(
            await Upload(client),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        );
        draft["requestedLevel"] = "1";
        draft["declaration"] = true;
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await client.PostAsJsonAsync(
                    "/api/v1/onboarding/Seller/complete",
                    new
                    {
                        draft,
                        confirmed = true,
                        expectedVersion = first.Onboarding.Version,
                    }
                )
            ).StatusCode
        );
    }

    [Fact]
    public async Task SelectedCertificates_OnlySelectedEvidenceIsReviewed_AndFullLibraryIsPreserved()
    {
        var (client, _) = await Account();
        using var dispose = client;
        var file = await Upload(client);
        var draft = JsonSerializer.SerializeToNode(
            Seller(file, "2", Certificate(file)),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        )!;
        var unselected = draft["certificates"]![0]!.DeepClone();
        unselected["id"] = "certificate-2";
        unselected["expiry"] = "2020-01-01";
        draft["certificates"]!.AsArray().Add(unselected);
        var response = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Seller/complete",
            new
            {
                draft,
                confirmed = true,
                selectedCertificateIds = new[] { "certificate-1" },
            }
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var result = (await response.Content.ReadFromJsonAsync<CompletionResponse>())!;
        Assert.Equal(2, result.Onboarding.Draft.GetProperty("certificates").GetArrayLength());
        var evidence = Assert.Single(result.Verification!.Snapshot.GetProperty("certificates").EnumerateArray());
        Assert.Equal("certificate-1", evidence.GetProperty("id").GetString());
        var stored = await client.GetFromJsonAsync<OnboardingResponse[]>("/api/v1/onboarding");
        Assert.Equal(2, Assert.Single(stored!).Draft.GetProperty("certificates").GetArrayLength());
    }

    [Theory]
    [InlineData("unknown")]
    [InlineData("certificate-1,certificate-1")]
    public async Task SelectedCertificates_RejectsUnknownOrDuplicateIds(string ids)
    {
        var (client, _) = await Account();
        using var dispose = client;
        var file = await Upload(client);
        var response = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Seller/complete",
            new
            {
                draft = Seller(file, "2", Certificate(file)),
                confirmed = true,
                selectedCertificateIds = ids.Split(','),
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("CERTIFICATE_SELECTION_INVALID", await response.Content.ReadAsStringAsync());
        Assert.Empty((await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!);
    }

    [Fact]
    public async Task SelectedCertificates_IndependentPendingCasesRemainPending_AndDuplicatesAreBlocked()
    {
        var (client, _) = await Account();
        using var dispose = client;
        var file = await Upload(client);
        var draft = JsonSerializer.SerializeToNode(
            Seller(file, "2", Certificate(file)),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        )!;
        var second = draft["certificates"]![0]!.DeepClone();
        second["id"] = "certificate-2";
        draft["certificates"]!.AsArray().Add(second);
        var firstResponse = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Seller/complete",
            new
            {
                draft,
                confirmed = true,
                selectedCertificateIds = new[] { "certificate-1" },
            }
        );
        Assert.Equal(HttpStatusCode.OK, firstResponse.StatusCode);
        var first = (await firstResponse.Content.ReadFromJsonAsync<CompletionResponse>())!;
        var duplicate = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Seller/complete",
            new
            {
                draft,
                confirmed = true,
                expectedVersion = first.Onboarding.Version,
                selectedCertificateIds = new[] { "certificate-1" },
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);
        Assert.Contains("CERTIFICATE_ALREADY_SUBMITTED", await duplicate.Content.ReadAsStringAsync());
        var next = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Seller/complete",
            new
            {
                draft,
                confirmed = true,
                expectedVersion = first.Onboarding.Version,
                selectedCertificateIds = new[] { "certificate-2" },
            }
        );
        Assert.Equal(HttpStatusCode.OK, next.StatusCode);
        var history = (await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!;
        var basic = Assert.Single(history, c => c.RequestedLevel == 1);
        Assert.Equal("Submitted", basic.Status);
        var reviews = history.Where(c => c.RequestedLevel == 2).ToArray();
        Assert.Equal(2, reviews.Length);
        Assert.All(reviews, c => Assert.Equal("Submitted", c.Status));
        Assert.All(reviews, c => Assert.Equal(1, c.Snapshot.GetProperty("certificates").GetArrayLength()));
    }

    [Fact]
    public async Task SelectedCertificates_LegalOnlyUpdatePreservesCertificateLibraryAndPendingReview()
    {
        var (client, _) = await Account();
        using var dispose = client;
        var file = await Upload(client);
        var first = await Complete(client, Seller(file, "2", Certificate(file)));
        var replacement = await Upload(client, "new-legal-document");
        var draft = JsonSerializer.SerializeToNode(
            Seller(replacement, "2", Certificate(file)),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        )!;
        // Old certificates are not part of this review and do not block a legal-only update.
        draft["certificates"]![0]!["expiry"] = "2020-01-01";
        var response = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Seller/complete",
            new
            {
                draft,
                confirmed = true,
                expectedVersion = first.Onboarding.Version,
                selectedCertificateIds = Array.Empty<string>(),
            }
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var result = (await response.Content.ReadFromJsonAsync<CompletionResponse>())!;
        Assert.Equal(1, result.Verification!.RequestedLevel);
        Assert.Empty(result.Verification.Snapshot.GetProperty("certificates").EnumerateArray());
        Assert.Single(result.Onboarding.Draft.GetProperty("certificates").EnumerateArray());
        var history = (await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!;
        Assert.Equal("Submitted", history.Single(c => c.Id == first.Verification!.Id).Status);
        Assert.Single(history, c => c.RequestedLevel == 2);
    }

    [Fact]
    public async Task CertificateWithdrawal_RemovesDeletedEvidenceFromTheAdminQueueAndKeepsOtherEvidencePending()
    {
        var (client, _) = await Account();
        using var sellerDispose = client;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var file = await Upload(client);
        var draft = JsonSerializer.SerializeToNode(
            Seller(file, "2", Certificate(file)),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        )!;
        var other = draft["certificates"]![0]!.DeepClone();
        other["id"] = "certificate-2";
        draft["certificates"]!.AsArray().Add(other);
        var created = await Complete(client, draft);
        var original = created.Verification!;

        draft["certificates"]!.AsArray().RemoveAt(0);
        var save = await client.PutAsJsonAsync(
            "/api/v1/onboarding/Seller",
            new { draft, expectedVersion = created.Onboarding.Version }
        );
        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        var stored = (await save.Content.ReadFromJsonAsync<OnboardingResponse>())!;
        Assert.Equal("certificate-2", stored.Draft.GetProperty("certificates")[0].GetProperty("id").GetString());

        var history = (await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!;
        Assert.Equal("Withdrawn", history.Single(c => c.Id == original.Id).Status);
        Assert.Equal(2, history.Single(c => c.Id == original.Id).Snapshot.GetProperty("certificates").GetArrayLength());
        Assert.Single(history, c => c.RequestedLevel == 1 && c.Status == "Submitted");
        var remaining = Assert.Single(history, c => c.RequestedLevel == 2 && c.Status == "Submitted");
        Assert.Equal(
            "certificate-2",
            Assert.Single(remaining.Snapshot.GetProperty("certificates").EnumerateArray()).GetProperty("id").GetString()
        );

        var adminCases = (
            await admin.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/admin/verification")
        )!;
        Assert.Equal("Withdrawn", adminCases.Single(c => c.Id == original.Id).Status);
        Assert.Contains(adminCases, c => c.Id == remaining.Id && c.Status == "Submitted");
        var staleReview = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{original.Id}/decisions",
            Review(original, "Reject")
        );
        Assert.Equal(HttpStatusCode.Conflict, staleReview.StatusCode);
    }

    [Fact]
    public async Task CertificateWithdrawal_RepairsCertificateAlreadyRemovedFromTheStoredDraft()
    {
        var (client, owner) = await Account();
        using var sellerDispose = client;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var file = await Upload(client);
        var created = await Complete(client, Seller(file, "2", Certificate(file)));
        var original = created.Verification!;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var record = await db.OnboardingRecords.SingleAsync(r => r.OwnerId == owner);
            var draft = JsonNode.Parse(record.DraftJson)!;
            draft["certificates"] = new JsonArray();
            record.DraftJson = draft.ToJsonString();
            await db.SaveChangesAsync();
        }

        // The admin queue also repairs the mismatch when it is the first screen loaded.
        var adminCases = (
            await admin.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/admin/verification")
        )!;
        Assert.Equal("Withdrawn", adminCases.Single(c => c.Id == original.Id).Status);
        var history = (await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!;
        Assert.Single(history, c => c.RequestedLevel == 1 && c.Status == "Submitted");
        Assert.Single(history, c => c.RequestedLevel == 2 && c.Status == "Withdrawn");
        Assert.DoesNotContain(history, c => c.RequestedLevel == 2 && c.Status == "Submitted");
    }

    [Fact]
    public async Task SelectedCertificates_EmptySelectionRequiresLegalEvidence()
    {
        var (client, _) = await Account();
        using var dispose = client;
        var response = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Seller/complete",
            new
            {
                draft = Seller(),
                confirmed = true,
                selectedCertificateIds = Array.Empty<string>(),
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains("CERTIFICATE_SELECTION_INVALID", await response.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task SelectedCertificates_NewVersionPreservesApproval_AndApprovedIdentityCannotBeResubmitted()
    {
        var (client, _) = await Account();
        using var dispose = client;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var file = await Upload(client);
        var completed = await Complete(client, Seller(file, "2", Certificate(file)));
        await ApproveBasic(admin, client);
        var evidence = await Upload(admin, "official source");
        var reviewed = await VerifyCertificate(
            admin,
            completed.Verification!,
            SourceReview(completed.Verification!, evidence)
        );
        var approval = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{reviewed.Id}/decisions",
            Review(reviewed, "Approve")
        );
        Assert.Equal(HttpStatusCode.OK, approval.StatusCode);
        var draft = JsonSerializer.SerializeToNode(
            Seller(file, "2", Certificate(file)),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        )!;
        var duplicate = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Seller/complete",
            new
            {
                draft,
                confirmed = true,
                expectedVersion = completed.Onboarding.Version,
                selectedCertificateIds = new[] { "certificate-1" },
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);
        Assert.Contains("CERTIFICATE_ALREADY_SUBMITTED", await duplicate.Content.ReadAsStringAsync());
        var replacement = draft["certificates"]![0]!.DeepClone();
        replacement["id"] = "new-version";
        replacement["number"] = "NEW-002";
        draft["certificates"]!.AsArray().Add(replacement);
        var response = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Seller/complete",
            new
            {
                draft,
                confirmed = true,
                expectedVersion = completed.Onboarding.Version,
                selectedCertificateIds = new[] { "new-version" },
            }
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var result = (await response.Content.ReadFromJsonAsync<CompletionResponse>())!;
        Assert.Equal(2, result.Onboarding.Draft.GetProperty("certificates").GetArrayLength());
        var history = (await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!;
        Assert.Equal("Approved", history.Single(c => c.Id == reviewed.Id).Status);
        Assert.Equal("Submitted", history.Single(c => c.Id == result.Verification!.Id).Status);
        draft["certificates"]!.AsArray().RemoveAt(0);
        var save = await client.PutAsJsonAsync(
            "/api/v1/onboarding/Seller",
            new { draft, expectedVersion = result.Onboarding.Version }
        );
        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        history = (await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!;
        Assert.Equal("Approved", history.Single(c => c.Id == reviewed.Id).Status);
        Assert.Equal("Submitted", history.Single(c => c.Id == result.Verification!.Id).Status);
    }

    private static object[] Certificate(AttachmentResponse file) =>
        [
            new
            {
                id = "certificate-1",
                name = "ISO 22000",
                number = "TEST-001",
                issuer = "Test certification body",
                scope = "Rice packing facility",
                expiry = DateTime.UtcNow.AddYears(1).ToString("yyyy-MM-dd"),
                file,
            },
        ];

    [Theory]
    [InlineData("0")]
    [InlineData("1")]
    [InlineData("2")]
    [InlineData("3")]
    [InlineData(null)]
    public async Task Evidence_DeterminesReviewLevel_RegardlessOfClientSelection(string? claimedLevel)
    {
        var (client, _) = await Account();
        using var dispose = client;
        JsonNode Draft(object? license = null, object[]? certificates = null)
        {
            var result = JsonSerializer.SerializeToNode(
                Seller(license, claimedLevel ?? "", certificates),
                new JsonSerializerOptions(JsonSerializerDefaults.Web)
            )!;
            if (claimedLevel is null)
                result.AsObject().Remove("requestedLevel");
            return result;
        }
        var noDocuments = await Complete(client, Draft());
        Assert.Equal(0, noDocuments.TrustLevel);
        Assert.Null(noDocuments.Verification);
        Assert.Equal("0", noDocuments.Onboarding.Draft.GetProperty("requestedLevel").GetString());
        var file = await Upload(client);
        var orphanCertificate = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Seller/complete",
            new
            {
                draft = Draft(null, Certificate(file)),
                confirmed = true,
                expectedVersion = noDocuments.Onboarding.Version,
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, orphanCertificate.StatusCode);
        var basic = await Complete(client, Draft(file), version: noDocuments.Onboarding.Version);
        Assert.Equal(0, basic.TrustLevel);
        Assert.Equal(1, basic.Verification!.RequestedLevel);
        Assert.Equal("Submitted", basic.Verification.Status);
        Assert.Equal("1", basic.Onboarding.Draft.GetProperty("requestedLevel").GetString());
        var advanced = await Complete(client, Draft(file, Certificate(file)), version: basic.Onboarding.Version);
        Assert.Equal(0, advanced.TrustLevel);
        Assert.Equal(2, advanced.Verification!.RequestedLevel);
        Assert.Equal("Submitted", advanced.Verification.Status);
        Assert.Equal("2", advanced.Onboarding.Draft.GetProperty("requestedLevel").GetString());
        var repeated = await Complete(client, Draft(file, Certificate(file)), version: advanced.Onboarding.Version);
        Assert.Equal(advanced.Verification.Id, repeated.Verification!.Id);
        var cases = (await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!;
        Assert.Equal(2, cases.Length);
        Assert.All(
            cases,
            c =>
            {
                Assert.Equal("Submitted", c.Status);
                Assert.Empty(c.Decisions);
            }
        );
    }

    private static object Review(VerificationResponse c, string action, bool checks = true) =>
        new
        {
            action,
            expectedVersion = c.Version,
            reason = "Decision based on reviewed originals",
            sourceNotes = "INTERNAL SOURCE NOTES: issuer register checked",
            documentsChecked = checks,
            identityChecked = checks,
            scopeChecked = checks,
        };

    private static async Task<VerificationResponse> ApproveBasic(HttpClient admin, HttpClient seller)
    {
        var basic = (await seller.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!.Single(
            c => c.RequestedLevel == 1 && c.Status == "Submitted"
        );
        var response = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{basic.Id}/decisions",
            Review(basic, "Approve")
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(
            1,
            (await seller.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!.Profile.TrustLevel
        );
        return (await response.Content.ReadFromJsonAsync<VerificationResponse>())!;
    }

    private static CertificateReviewRequest SourceReview(
        VerificationResponse c,
        AttachmentResponse? evidence,
        string outcome = "Verified",
        string number = "TEST-001",
        string source = "https://www.iafcertsearch.org/certification/test-001",
        string certificateId = "certificate-1",
        string recordId = "SOURCE-001"
    ) =>
        new()
        {
            ExpectedVersion = c.Version,
            CertificateId = certificateId,
            Outcome = outcome,
            SourceUrl = source,
            RecordId = recordId,
            Number = number,
            Issuer = "Test certification body",
            CompanyName = "Onboarding Test Company",
            Address = "Test address, Vietnam",
            Scope = "Rice packing facility",
            RegistryStatus = "Active",
            ValidUntil = DateTimeOffset.UtcNow.AddMonths(6),
            EvidenceFileId = evidence?.Id,
            Notes = "INTERNAL REVIEW: company and packing facility confirmed in issuer register",
            SourceChecked = true,
            IdentityChecked = true,
            ScopeChecked = true,
        };

    private static async Task<VerificationResponse> VerifyCertificate(
        HttpClient admin,
        VerificationResponse c,
        CertificateReviewRequest request
    )
    {
        var response = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{c.Id}/certificates",
            request
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<VerificationResponse>())!;
    }

    [Fact]
    public async Task L2_SourceReview_CanSaveEvidenceAndNotesBeforeVerification()
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var original = await Upload(seller);
        var done = await Complete(seller, Seller(original, "2", Certificate(original)));
        var submission = done.Verification!;
        await ApproveBasic(admin, seller);
        var evidence = await Upload(admin, "issuer confirmation to review");
        var endpoint = $"/api/v1/onboarding/admin/verification/{submission.Id}";
        var response = await admin.PostAsJsonAsync(
            $"{endpoint}/certificates",
            new
            {
                expectedVersion = submission.Version,
                certificateId = "certificate-1",
                evidenceFileId = evidence.Id,
                notes = "Đã nhận bằng chứng từ đơn vị cấp.",
            }
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var pending = (await response.Content.ReadFromJsonAsync<VerificationResponse>())!;
        var review = Assert.Single(pending.CertificateReviews!);
        Assert.Equal("Pending", review.Outcome);
        Assert.NotNull(review.EvidenceFile);
        Assert.Equal(evidence.Id, review.EvidenceFile.Id);
        Assert.Equal("Đã nhận bằng chứng từ đơn vị cấp.", review.Notes);

        var earlyApproval = await admin.PostAsJsonAsync($"{endpoint}/decisions", Review(pending, "Approve"));
        Assert.Equal(HttpStatusCode.BadRequest, earlyApproval.StatusCode);
        Assert.Equal(
            "CERTIFICATE_VERIFICATION_REQUIRED",
            (await earlyApproval.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );

        var verified = await VerifyCertificate(admin, pending, SourceReview(pending, evidence));
        var approval = await admin.PostAsJsonAsync($"{endpoint}/decisions", Review(verified, "Approve"));
        Assert.Equal(HttpStatusCode.OK, approval.StatusCode);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task L2_SourceReview_CanVerifyAndApproveWithoutAnEvidenceFileOrNotes(bool omitFields)
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var original = await Upload(seller);
        var done = await Complete(seller, Seller(original, "2", Certificate(original)));
        var submission = done.Verification!;
        await ApproveBasic(admin, seller);
        var endpoint = $"/api/v1/onboarding/admin/verification/{submission.Id}";
        var payload = JsonSerializer.SerializeToNode(
            SourceReview(submission, null, source: ""),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        )!.AsObject();
        if (omitFields)
        {
            payload.Remove("evidenceFileId");
            payload.Remove("notes");
        }
        else
        {
            payload["evidenceFileId"] = "";
            payload["notes"] = "  ";
        }

        var response = await admin.PostAsJsonAsync($"{endpoint}/certificates", payload);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var reviewed = (await response.Content.ReadFromJsonAsync<VerificationResponse>())!;
        var review = Assert.Single(reviewed.CertificateReviews!);
        Assert.Equal("Verified", review.Outcome);
        Assert.Null(review.EvidenceFile);
        Assert.Null(review.EvidenceSha256);
        Assert.Empty(review.Notes);

        var approval = await admin.PostAsJsonAsync($"{endpoint}/decisions", Review(reviewed, "Approve"));
        Assert.Equal(HttpStatusCode.OK, approval.StatusCode);
        Assert.Equal("Approved", (await approval.Content.ReadFromJsonAsync<VerificationResponse>())!.Status);
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task L2_SourceReview_AcceptsOmittedRecordIdAndSourceUrl_WithEvidence(bool omitRecordId, bool omitSourceUrl)
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var original = await Upload(seller);
        var done = await Complete(seller, Seller(original, "2", Certificate(original)));
        await ApproveBasic(admin, seller);
        var evidence = await Upload(admin, "issuer confirmation attached as evidence");
        const string sourceUrl = "https://www.iafcertsearch.org/";
        var payload = JsonSerializer.SerializeToNode(
            SourceReview(done.Verification!, evidence, source: sourceUrl, recordId: ""),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        )!;
        if (omitRecordId)
            payload.AsObject().Remove("recordId");
        if (omitSourceUrl)
            payload.AsObject().Remove("sourceUrl");
        var response = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{done.Verification!.Id}/certificates",
            payload
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var reviewed = (await response.Content.ReadFromJsonAsync<VerificationResponse>())!;
        var review = Assert.Single(reviewed.CertificateReviews!);
        Assert.Equal("", review.RecordId);
        Assert.Equal(omitSourceUrl ? "" : sourceUrl, review.SourceUrl);
        Assert.Equal("Verified", review.Outcome);
        Assert.NotNull(review.EvidenceFile);
        Assert.Equal(evidence.Id, review.EvidenceFile.Id);
        var approval = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{reviewed.Id}/decisions",
            Review(reviewed, "Approve")
        );
        Assert.Equal(HttpStatusCode.OK, approval.StatusCode);
    }

    [Fact]
    public async Task L2_RequiresAdminChecks_PreservesSnapshot_AndHidesInternalNotes()
    {
        var (client, _) = await Account();
        using var dispose = client;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var file = await Upload(client);
        var declared = JsonSerializer.SerializeToNode(
            Certificate(file),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        )!;
        declared[0]!["scope"] = "All agricultural products worldwide";
        var draft = Seller(file, "2", [declared[0]!.DeepClone()]);
        var done = await Complete(client, draft);
        Assert.Equal(0, done.TrustLevel);
        Assert.Equal("Submitted", done.Verification!.Status);
        var endpoint = $"/api/v1/onboarding/admin/verification/{done.Verification.Id}/decisions";
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await client.PostAsJsonAsync(endpoint, Review(done.Verification, "Approve"))).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await admin.PostAsJsonAsync(endpoint, Review(done.Verification, "Approve", false))).StatusCode
        );
        var noBasic = await admin.PostAsJsonAsync(endpoint, Review(done.Verification, "Approve"));
        Assert.Equal(HttpStatusCode.BadRequest, noBasic.StatusCode);
        Assert.Equal(
            "BASIC_VERIFICATION_REQUIRED",
            (await noBasic.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );
        await ApproveBasic(admin, client);
        var noEvidence = await admin.PostAsJsonAsync(endpoint, Review(done.Verification, "Approve"));
        Assert.Equal(HttpStatusCode.BadRequest, noEvidence.StatusCode);
        Assert.Equal(
            "CERTIFICATE_VERIFICATION_REQUIRED",
            (await noEvidence.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );
        var evidence = await Upload(admin, "official source record");
        var reviewed = await VerifyCertificate(admin, done.Verification, SourceReview(done.Verification, evidence));
        var review = Assert.Single(reviewed.CertificateReviews!);
        Assert.Equal("ManualOfficialSource", review.Method);
        Assert.NotNull(review.EvidenceFile);
        Assert.Equal(evidence.Id, review.EvidenceFile.Id);
        Assert.Equal(64, review.FileSha256.Length);
        Assert.NotNull(review.EvidenceSha256);
        Assert.Equal(64, review.EvidenceSha256.Length);
        Assert.NotEqual(review.FileSha256, review.EvidenceSha256);
        Assert.NotNull(review.Ocr);
        var draftEdit = await client.PutAsJsonAsync(
            "/api/v1/onboarding/Seller",
            new
            {
                draft = Seller(file, "2", Certificate(file), "EDITED DRAFT NAME"),
                expectedVersion = done.Onboarding.Version,
            }
        );
        Assert.Equal(HttpStatusCode.OK, draftEdit.StatusCode);
        var approvedResponse = await admin.PostAsJsonAsync(endpoint, Review(reviewed, "Approve"));
        Assert.Equal(HttpStatusCode.OK, approvedResponse.StatusCode);
        var approved = (await approvedResponse.Content.ReadFromJsonAsync<VerificationResponse>())!;
        Assert.Equal("Onboarding Test Company", approved.CompanyName);
        Assert.Equal("Approved", approved.Status);
        Assert.Equal(2, approved.Decisions.Last().ResultingLevel);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await admin.PostAsJsonAsync(endpoint, Review(done.Verification, "Reject"))).StatusCode
        );
        var sellerCases = (await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!;
        Assert.All(sellerCases.SelectMany(c => c.Decisions), d => Assert.Empty(d.SourceNotes));
        Assert.All(sellerCases, c => Assert.Empty(c.CertificateReviews!));
        Assert.Equal(
            "Verified",
            Assert.Single(sellerCases.Single(c => c.Id == reviewed.Id).CertificateStatuses!).Outcome
        );
        Assert.Equal(review.ValidUntil, approved.ValidUntil);
        var verified = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!.Profile;
        Assert.Equal(2, verified.TrustLevel);
        Assert.Contains("Rice packing facility", verified.VerificationScope);
        Assert.DoesNotContain("worldwide", verified.VerificationScope);
        Assert.NotNull(verified.VerificationValidUntil);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db
                .SellerProfiles.Where(p => p.Id == verified.Id)
                .ExecuteUpdateAsync(set =>
                    set.SetProperty(p => p.Status, VYGO.Api.Features.Suppliers.Models.SellerProfileStatus.Published)
                );
        }
        using var guest = factory.NewClient();
        var publicProfile = (await guest.GetFromJsonAsync<SupplierResponse>($"/api/v1/suppliers/{verified.Id}"))!;
        var publicCertificate = Assert.Single(publicProfile.Certificates!);
        Assert.Equal(review.Scope, publicCertificate.Scope);
        Assert.DoesNotContain("worldwide", publicCertificate.Scope);
        Assert.Equal(review.CheckedAt, publicCertificate.CheckedAt);
        Assert.Equal(review.ValidUntil, publicCertificate.ValidUntil);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db
                .VerificationCases.Where(c => c.Id == approved.Id)
                .ExecuteUpdateAsync(set => set.SetProperty(c => c.ValidUntil, DateTimeOffset.UtcNow.AddMinutes(-1)));
        }
        var afterExpiry = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!.Profile;
        Assert.Equal(1, afterExpiry.TrustLevel);
        Assert.Null(afterExpiry.VerificationScope);
        Assert.Null(afterExpiry.VerificationValidUntil);
        var expired = (
            await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification")
        )!.Single(c => c.Id == approved.Id);
        Assert.Equal("Expired", expired.Status);
        Assert.Equal("Expire", expired.Decisions.Last().Action);
    }

    [Fact]
    public async Task CertificateReviews_RequireAdmin_OwnedSourceEvidence_AndOfficialHost()
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var (other, _) = await Account("Admin");
        using var otherDispose = other;
        var file = await Upload(seller);
        var c = (await Complete(seller, Seller(file, "2", Certificate(file)))).Verification!;
        var evidence = await Upload(admin, "registry export");
        var endpoint = $"/api/v1/onboarding/admin/verification/{c.Id}/certificates";
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await seller.PostAsJsonAsync(endpoint, SourceReview(c, evidence))).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await other.PostAsJsonAsync(endpoint, SourceReview(c, evidence))).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await admin.PostAsJsonAsync(
                    endpoint,
                    SourceReview(c, evidence, source: "https://iafcertsearch.org.attacker.example/cert")
                )
            ).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await admin.PostAsJsonAsync(endpoint, SourceReview(c, evidence, number: "WRONG-002"))).StatusCode
        );
        var duplicate = await Upload(admin);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await admin.PostAsJsonAsync(endpoint, SourceReview(c, duplicate))).StatusCode
        );
        foreach (
            var (key, value) in new (string Key, JsonNode? Value)[]
            {
                ("sourceChecked", JsonValue.Create(false)),
                ("identityChecked", JsonValue.Create(false)),
                ("scopeChecked", JsonValue.Create(false)),
                ("registryStatus", JsonValue.Create("Suspended")),
                ("validUntil", JsonValue.Create(DateTimeOffset.UtcNow.AddDays(-1))),
                ("validUntil", null),
            }
        )
        {
            var invalid = JsonSerializer.SerializeToNode(
                SourceReview(c, evidence),
                new JsonSerializerOptions(JsonSerializerDefaults.Web)
            )!;
            invalid[key] = value;
            Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(endpoint, invalid)).StatusCode);
        }
        Assert.Equal(
            HttpStatusCode.OK,
            (
                await other.PostAsync($"/api/v1/onboarding/files/{file.Id.Split('/').Last()}/certificate-ocr", null)
            ).StatusCode
        );
        var (stranger, _) = await Account();
        using var strangerDispose = stranger;
        Assert.Equal(
            HttpStatusCode.NotFound,
            (
                await stranger.PostAsync($"/api/v1/onboarding/files/{file.Id.Split('/').Last()}/certificate-ocr", null)
            ).StatusCode
        );
        var saved = await VerifyCertificate(admin, c, SourceReview(c, evidence));
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await admin.PostAsJsonAsync(endpoint, SourceReview(c, evidence))).StatusCode
        );
        Assert.NotEqual(c.Version, saved.Version);
    }

    [Fact]
    public async Task CertificateReviews_AppendHistory_AndLatestMismatchBlocksApproval()
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var file = await Upload(seller);
        var c = (await Complete(seller, Seller(file, "2", Certificate(file)))).Verification!;
        await ApproveBasic(admin, seller);
        var evidence = await Upload(admin, "registry export");
        c = await VerifyCertificate(admin, c, SourceReview(c, evidence));
        c = await VerifyCertificate(admin, c, SourceReview(c, evidence, "Mismatch", "DIFFERENT-002"));
        Assert.Equal(2, c.CertificateReviews!.Count);
        Assert.Equal("Mismatch", Assert.Single(c.CertificateStatuses!).Outcome);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await admin.PostAsJsonAsync(
                    $"/api/v1/onboarding/admin/verification/{c.Id}/decisions",
                    Review(c, "Approve")
                )
            ).StatusCode
        );
        c = await VerifyCertificate(admin, c, SourceReview(c, evidence, "LookupUnavailable"));
        Assert.Equal("LookupUnavailable", Assert.Single(c.CertificateStatuses!).Outcome);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await admin.PostAsJsonAsync(
                    $"/api/v1/onboarding/admin/verification/{c.Id}/decisions",
                    Review(c, "Approve")
                )
            ).StatusCode
        );
    }

    [Fact]
    public async Task EveryCertificateRequiresReview_AndOldOrMissingEvidenceCannotGrantL2()
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var file = await Upload(seller);
        var certificates = JsonSerializer
            .SerializeToNode(Certificate(file), new JsonSerializerOptions(JsonSerializerDefaults.Web))!
            .AsArray();
        var second = certificates[0]!.DeepClone();
        second["id"] = "certificate-2";
        certificates.Add(second);
        var draft = JsonSerializer.SerializeToNode(
            Seller(file, "2"),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        )!;
        draft["certificates"] = certificates;
        var c = (await Complete(seller, draft)).Verification!;
        await ApproveBasic(admin, seller);
        var evidence = await Upload(admin, "registry export");
        c = await VerifyCertificate(admin, c, SourceReview(c, evidence));
        var decisions = $"/api/v1/onboarding/admin/verification/{c.Id}/decisions";
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await admin.PostAsJsonAsync(decisions, Review(c, "Approve"))).StatusCode
        );
        c = await VerifyCertificate(admin, c, SourceReview(c, evidence, certificateId: "certificate-2"));
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var entity = await db.VerificationCases.SingleAsync(v => v.Id == c.Id);
            var history = VYGO.Api.Features.Onboarding.Services.CertificateVerificationPolicy.History(entity);
            history[0] = history[0] with { CheckedAt = DateTimeOffset.UtcNow.AddDays(-31) };
            entity.CertificateReviewsJson = JsonSerializer.Serialize(history);
            await db.SaveChangesAsync();
        }
        c = (await admin.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/admin/verification"))!.Single(v =>
            v.Id == c.Id
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await admin.PostAsJsonAsync(decisions, Review(c, "Approve"))).StatusCode
        );
        c = await VerifyCertificate(admin, c, SourceReview(c, evidence));
        using (var scope = factory.Services.CreateScope())
        {
            var config = scope.ServiceProvider.GetRequiredService<Microsoft.Extensions.Configuration.IConfiguration>();
            var root = config["Documents:StoragePath"]!;
            await File.WriteAllTextAsync(
                Path.Combine(root, Guid.Parse(evidence.Id.Split('/').Last()).ToString("N")),
                "tampered evidence"
            );
        }
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await admin.PostAsJsonAsync(decisions, Review(c, "Approve"))).StatusCode
        );
    }

    [Fact]
    public async Task CertificatesWithoutExpiry_RequireSourceStatus_AndGetReviewDeadline()
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var file = await Upload(seller);
        var draft = JsonSerializer.SerializeToNode(
            Seller(file, "2", Certificate(file)),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        )!;
        draft["certificates"]![0]!["expiry"] = "";
        draft["certificates"]![0]!["noExpiry"] = true;
        var c = (await Complete(seller, draft)).Verification!;
        await ApproveBasic(admin, seller);
        var evidence = await Upload(admin, "registry export");
        var request = JsonSerializer.SerializeToNode(
            SourceReview(c, evidence),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        )!;
        request["validUntil"] = null;
        request["sourceHasNoExpiry"] = true;
        var response = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{c.Id}/certificates",
            request
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        c = (await response.Content.ReadFromJsonAsync<VerificationResponse>())!;
        var approved = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{c.Id}/decisions",
            Review(c, "Approve")
        );
        Assert.Equal(HttpStatusCode.OK, approved.StatusCode);
        var result = (await approved.Content.ReadFromJsonAsync<VerificationResponse>())!;
        Assert.InRange(result.ValidUntil!.Value, DateTimeOffset.UtcNow.AddDays(29), DateTimeOffset.UtcNow.AddDays(31));
    }

    [Fact]
    public async Task FdaRegistrationCannotBeApprovedAsCertification_AndSelfReviewIsRejected()
    {
        var (seller, _) = await Account();
        using var sellerDispose = seller;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var file = await Upload(seller);
        var draft = JsonSerializer.SerializeToNode(
            Seller(file, "2", Certificate(file)),
            new JsonSerializerOptions(JsonSerializerDefaults.Web)
        )!;
        draft["certificates"]![0]!["name"] = "FDA Food Facility";
        var c = (await Complete(seller, draft)).Verification!;
        var evidence = await Upload(admin, "FDA registration confirmation");
        var response = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{c.Id}/certificates",
            SourceReview(c, evidence, source: "https://www.access.fda.gov/")
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(
            "REGISTRATION_NOT_CERTIFICATION",
            (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );
        var ownFile = await Upload(admin, "own certificate");
        var own = (await Complete(admin, Seller(ownFile, "2", Certificate(ownFile)))).Verification!;
        var self = await admin.PostAsJsonAsync(
            $"/api/v1/onboarding/admin/verification/{own.Id}/certificates",
            SourceReview(own, evidence)
        );
        Assert.Equal(HttpStatusCode.BadRequest, self.StatusCode);
        Assert.Equal(
            "SELF_REVIEW_FORBIDDEN",
            (await self.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );
    }

    [Fact]
    public async Task RequestChanges_ResubmitsNewSnapshot_AndRetainsL1()
    {
        var (client, _) = await Account();
        using var dispose = client;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var file = await Upload(client);
        var first = await Complete(client, Seller(file, "2", Certificate(file)));
        await ApproveBasic(admin, client);
        Assert.Equal(
            HttpStatusCode.OK,
            (
                await admin.PostAsJsonAsync(
                    $"/api/v1/onboarding/admin/verification/{first.Verification!.Id}/decisions",
                    Review(first.Verification, "RequestChanges")
                )
            ).StatusCode
        );
        var replacement = await Upload(client, "new evidence");
        var next = await Complete(
            client,
            Seller(file, "2", Certificate(replacement)),
            version: first.Onboarding.Version
        );
        Assert.Equal(1, next.TrustLevel);
        Assert.NotEqual(first.Verification.Id, next.Verification!.Id);
        var cases = (await client.GetFromJsonAsync<VerificationResponse[]>("/api/v1/onboarding/verification"))!;
        Assert.Equal("Superseded", cases.Single(c => c.Id == first.Verification.Id).Status);
        Assert.NotEmpty(cases.Single(c => c.Id == first.Verification.Id).Decisions);
    }

    [Fact]
    public async Task RevokedBasicDocuments_CannotBeReuploadedToBypassRevocation()
    {
        var (client, _) = await Account();
        using var dispose = client;
        var (admin, _) = await Account("Admin");
        using var adminDispose = admin;
        var file = await Upload(client);
        var first = await Complete(client, Seller(file, "1"));
        var approved = await ApproveBasic(admin, client);
        Assert.Equal(
            HttpStatusCode.OK,
            (
                await admin.PostAsJsonAsync(
                    $"/api/v1/onboarding/admin/verification/{approved.Id}/decisions",
                    Review(approved, "Revoke")
                )
            ).StatusCode
        );
        var duplicate = await Upload(client);
        var response = await client.PostAsJsonAsync(
            "/api/v1/onboarding/Seller/complete",
            new
            {
                draft = Seller(duplicate, "1"),
                confirmed = true,
                expectedVersion = first.Onboarding.Version,
            }
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(
            "DOCUMENT_REVOKED",
            (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("errorCode").GetString()
        );
        Assert.Equal(
            0,
            (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!.Profile.TrustLevel
        );
    }
}
