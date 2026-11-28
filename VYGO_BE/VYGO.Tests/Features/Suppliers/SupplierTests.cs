using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

[Collection("Authentication")]
public sealed class SupplierTests(AuthApiFactory factory)
{
    private static string Unique() => $"Supplier{Guid.NewGuid():N}";

    private async Task<(HttpClient Client, AuthResponse Session)> Account(string role = "Seller")
    {
        var client = factory.NewClient();
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/register")
        {
            Content = JsonContent.Create(
                new
                {
                    displayName = "Supplier Test",
                    companyName = "VYGO Test",
                    email = $"{Guid.NewGuid():N}@example.test",
                    password = "Vygo_Test!2026",
                    role,
                }
            ),
        };
        request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        var result = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Created, result.StatusCode);
        var session = (await result.Content.ReadFromJsonAsync<AuthResponse>())!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        return (client, session);
    }

    private static SaveSellerProfileRequest Profile(
        string name,
        bool publish = true,
        string? version = null,
        string[]? categories = null,
        string[]? markets = null,
        string? province = null,
        string? avatar = null,
        StorefrontContent? storefront = null
    ) =>
        new()
        {
            DisplayName = name,
            SellerType = "Cooperative",
            Province = province ?? "Đắk Lắk",
            DescriptionVi = "Hợp tác xã cung cấp nông sản Việt Nam theo mùa vụ, thông tin do người bán tự khai.",
            MonthlyCapacityTons = 120.5m,
            Categories = categories ?? ["coffee"],
            Markets = markets ?? ["VN", "EU"],
            IsPublished = publish,
            ExpectedVersion = version,
            AvatarDataUrl = avatar,
            Storefront = storefront,
        };

    [Fact]
    public async Task TrustReport_UsesReviewedConclusions_AndNeverPublishesPrivateEvidence()
    {
        var account = await Account();
        using var client = account.Client;
        var created = await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique()));
        var saved = (await created.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        var now = DateTimeOffset.UtcNow;
        var checkedAt = now.AddDays(-2);
        var approvedAt = now.AddDays(-1);
        var until = now.AddDays(20);
        var original = new AttachmentResponse("PRIVATE_ORIGINAL_ID", "PRIVATE_SCAN.pdf", 123, "application/pdf");
        var proof = new AttachmentResponse("PRIVATE_EVIDENCE_ID", "PRIVATE_PROOF.pdf", 456, "application/pdf");
        var review = new CertificateReviewEvidence(
            Guid.NewGuid(),
            "cert-1",
            original.Id,
            "PRIVATE_HASH",
            "Verified",
            "ManualSource",
            "https://private-registry.test/PRIVATE_SOURCE",
            "PRIVATE_RECORD",
            "REVIEWED-123",
            "Reviewed issuer",
            "Reviewed legal entity",
            "Reviewed processing plant A",
            "Coffee packing at plant A only",
            "Active",
            now.AddDays(30),
            false,
            proof,
            "PRIVATE_EVIDENCE_HASH",
            "PRIVATE_ADMIN_NOTES",
            true,
            true,
            true,
            account.Session.User.Id,
            checkedAt,
            new("Read", "PRIVATE_OCR_HASH", checkedAt, new Dictionary<string, string>(), "PRIVATE_OCR_TEXT")
        );
        var snapshot = JsonSerializer.Serialize(
            new
            {
                company = new { companyName = "Reviewed legal entity", contactEmail = "PRIVATE_CONTACT@example.test" },
                license = original,
                certificates = new[]
                {
                    new
                    {
                        id = "cert-1",
                        name = "ISO 22000",
                        scope = "SELLER_REQUESTED_SCOPE",
                        file = original,
                    },
                },
                reference = "PRIVATE_REFERENCE_CONTACT",
            }
        );
        Guid certificateCaseId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var profile = await db.SellerProfiles.SingleAsync(x => x.Id == saved.Profile.Id);
            profile.TrustLevel = 2;
            profile.VerifiedAt = approvedAt;
            profile.VerificationValidUntil = until;
            var basic = new VerificationCase
            {
                OwnerId = account.Session.User.Id,
                SellerProfileId = profile.Id,
                RequestedLevel = 1,
                Status = "Approved",
                SnapshotJson = snapshot,
                CreatedAt = now.AddDays(-5),
            };
            basic.Decisions.Add(
                new()
                {
                    Action = "Approve",
                    ActorType = "Admin",
                    CreatedAt = approvedAt,
                    Reason = "PRIVATE_DECISION",
                    SourceNotes = "PRIVATE_SOURCE_NOTES",
                }
            );
            var certificate = new VerificationCase
            {
                OwnerId = account.Session.User.Id,
                SellerProfileId = profile.Id,
                RequestedLevel = 2,
                Status = "Approved",
                SnapshotJson = snapshot,
                CertificateReviewsJson = JsonSerializer.Serialize(new[] { review }),
                CreatedAt = now.AddDays(-4),
                ValidUntil = until,
            };
            certificate.Decisions.Add(
                new()
                {
                    Action = "Approve",
                    ActorType = "Admin",
                    CreatedAt = approvedAt,
                    Reason = "PRIVATE_DECISION",
                    SourceNotes = "PRIVATE_SOURCE_NOTES",
                }
            );
            certificateCaseId = certificate.Id;
            db.AddRange(basic, certificate);
            await db.SaveChangesAsync();
        }
        using var guest = factory.NewClient();
        var endpoint = $"/api/v1/suppliers/{saved.Profile.Id}/trust-report";
        var response = await guest.GetAsync(endpoint);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(response.Headers.CacheControl?.NoStore);
        var body = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("PRIVATE_", body);
        Assert.DoesNotContain("SELLER_REQUESTED_SCOPE", body);
        var report = (await response.Content.ReadFromJsonAsync<SupplierTrustReport>())!;
        Assert.Equal(2, report.Level);
        Assert.Equal(
            approvedAt.ToUnixTimeSeconds(),
            Assert.Single(report.Checks, x => x.Kind == "LegalIdentity").ReviewedAt!.Value.ToUnixTimeSeconds()
        );
        var cert = Assert.Single(report.Checks, x => x.Kind == "Certificate");
        Assert.Equal(review.Scope, cert.Scope);
        Assert.Equal(review.CompanyName, cert.SubjectName);
        Assert.Equal(review.Address, cert.FacilityAddress);
        Assert.Equal(review.CheckedAt, cert.ReviewedAt);
        Assert.Equal(until, cert.ValidUntil);
        Assert.Contains("Capacity", report.SelfDeclaredFields);
        var detail = (await guest.GetFromJsonAsync<SupplierResponse>($"/api/v1/suppliers/{saved.Profile.Id}"))!;
        Assert.Equal(report.Checks.Count, detail.TrustReport!.Checks.Count);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db
                .VerificationCases.Where(x => x.Id == certificateCaseId)
                .ExecuteUpdateAsync(x => x.SetProperty(c => c.ValidUntil, now.AddMinutes(-1)));
        }
        var expired = (await guest.GetFromJsonAsync<SupplierTrustReport>(endpoint))!;
        Assert.Equal(1, expired.Level);
        Assert.DoesNotContain(expired.Checks, x => x.Kind == "Certificate");
        var own = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!;
        Assert.Equal(
            HttpStatusCode.OK,
            (
                await client.PutAsJsonAsync(
                    "/api/v1/seller/profile",
                    Profile(own.Profile.DisplayName, publish: false, version: own.Version)
                )
            ).StatusCode
        );
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(endpoint)).StatusCode);
    }

    [Fact]
    public async Task TrustReport_L0AndMissingProfilesDoNotInventVerification()
    {
        var account = await Account();
        using var client = account.Client;
        var created = await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique()));
        var profile = (await created.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        using var guest = factory.NewClient();
        var report = (
            await guest.GetFromJsonAsync<SupplierTrustReport>($"/api/v1/suppliers/{profile.Profile.Id}/trust-report")
        )!;
        Assert.Equal(0, report.Level);
        Assert.Empty(report.Checks);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await guest.GetAsync($"/api/v1/suppliers/{Guid.NewGuid()}/trust-report")).StatusCode
        );
    }

    [Fact]
    public async Task QualityReport_UploadedFileRequiresOwnershipAndPublishedReference()
    {
        var account = await Account();
        using var client = account.Client;
        var name = Unique();
        var createdResponse = await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(name));
        Assert.Equal(HttpStatusCode.Created, createdResponse.StatusCode);
        var saved = (await createdResponse.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        var bytes = System.Text.Encoding.ASCII.GetBytes("%PDF-1.4\nLaboratory report\n%%EOF");
        using var upload = new MultipartFormDataContent();
        upload.Add(new ByteArrayContent(bytes), "file", "report.pdf");
        upload.Add(new StringContent("document"), "kind");
        var uploaded = await client.PostAsync("/api/v1/seller/product-assets", upload);
        Assert.Equal(HttpStatusCode.OK, uploaded.StatusCode);
        var asset = (
            await uploaded.Content.ReadFromJsonAsync<VYGO.Api.Features.Catalog.Contracts.ProductAssetResponse>()
        )!;
        var path = $"/api/v1/suppliers/{saved.Profile.Id}/reports/{asset.Id}";
        using var guest = factory.NewClient();
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(path)).StatusCode);
        StorefrontContent Content(Guid? id) =>
            new()
            {
                QualityReports =
                [
                    new()
                    {
                        Name = "LAB-001",
                        Laboratory = "Test lab",
                        Scope = "Rice lot A",
                        AssetId = id,
                        FileName = "report.pdf",
                    },
                ],
            };
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await client.PutAsJsonAsync(
                    "/api/v1/seller/profile",
                    Profile(name, version: saved.Version, storefront: Content(null))
                )
            ).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await client.PutAsJsonAsync(
                    "/api/v1/seller/profile",
                    Profile(name, version: saved.Version, storefront: Content(Guid.NewGuid()))
                )
            ).StatusCode
        );
        var other = await Account();
        using var otherClient = other.Client;
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await otherClient.PostAsJsonAsync(
                    "/api/v1/seller/profile",
                    Profile(Unique(), storefront: Content(asset.Id))
                )
            ).StatusCode
        );
        var response = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, version: saved.Version, storefront: Content(asset.Id))
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        saved = (await response.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        Assert.Equal(asset.Id, Assert.Single(saved.Profile.Storefront!.QualityReports).AssetId);
        var file = await guest.GetAsync(path);
        Assert.Equal(HttpStatusCode.OK, file.StatusCode);
        Assert.Equal("application/pdf", file.Content.Headers.ContentType!.MediaType);
        Assert.Equal(bytes, await file.Content.ReadAsByteArrayAsync());
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await guest.GetAsync($"/api/v1/suppliers/{saved.Profile.Id}/reports/{Guid.NewGuid()}")).StatusCode
        );
        var removed = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, version: saved.Version, storefront: new StorefrontContent())
        );
        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(path)).StatusCode);
    }

    [Fact]
    public async Task Storefront_PersistsPublishesAndPreservesContentForOlderClients()
    {
        var account = await Account();
        using var client = account.Client;
        var name = Unique();
        var content = new StorefrontContent
        {
            Tagline = "Từ vùng đất lành",
            Theme = "harvest",
            FoundedYear = 2006,
            GrowingAreaHectares = 25.5m,
            GrowingRegions = "An Giang",
            Delivery = "Giao trong 3 ngày",
            Payment = "Theo hợp đồng",
            Email = "sales@example.test",
            Website = "https://example.test",
            OffersInvoice = true,
            TaxId = "0123456789",
            LegalForm = "Hợp tác xã",
            BusinessRole = "producer",
            ContactTitle = "Sales manager",
            Languages = "Việt, Anh",
            MinimumOrder = "5 tấn gạo",
            ExportMarkets = "Úc",
            CustomerSegments = "Nhà nhập khẩu",
            Capacities =
            [
                new()
                {
                    ProductGroup = "Gạo",
                    MonthlyTons = 60,
                    Season = "Quanh năm",
                    LeadTime = "3 ngày",
                },
            ],
            Experiences =
            [
                new()
                {
                    Title = "Gạo xuất khẩu",
                    Description = "Đã giao 20 tấn gạo",
                    Market = "Úc",
                    DeliveredOn = new(2025, 1, 1),
                    EvidenceUrl = "https://example.test/delivery",
                },
            ],
            QualityReports =
            [
                new()
                {
                    Name = "LAB-001",
                    Laboratory = "Test lab",
                    Scope = "Lô gạo A",
                    TestedOn = new(2025, 1, 1),
                    ReportUrl = "https://example.test/report.pdf",
                },
            ],
        };
        var response = await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(name, storefront: content));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = (await response.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        var own = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!;
        Assert.Equal(25.5m, own.Profile.Storefront!.GrowingAreaHectares);
        using var guest = factory.NewClient();
        var published = (await guest.GetFromJsonAsync<SupplierResponse>($"/api/v1/suppliers/{created.Profile.Id}"))!;
        Assert.Equal(content.Tagline, published.Storefront!.Tagline);
        Assert.True(published.Storefront.OffersInvoice);
        Assert.Equal(content.TaxId, published.Storefront.TaxId);
        Assert.Equal("Úc", published.Storefront.ExportMarkets);
        Assert.Equal(60, Assert.Single(published.Storefront.Capacities).MonthlyTons);
        Assert.Equal("https://example.test/delivery", Assert.Single(published.Storefront.Experiences).EvidenceUrl);
        Assert.Equal("Lô gạo A", Assert.Single(published.Storefront.QualityReports).Scope);
        Assert.Empty(published.Certificates!);
        Assert.Equal(0, published.TrustLevel);
        var updated = await client.PutAsJsonAsync("/api/v1/seller/profile", Profile(name, version: own.Version));
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        Assert.Equal(
            "harvest",
            (await updated.Content.ReadFromJsonAsync<SellerProfileResponse>())!.Profile.Storefront!.Theme
        );
        var current = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!;
        await client.PutAsJsonAsync("/api/v1/seller/profile", Profile(name, publish: false, version: current.Version));
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await guest.GetAsync($"/api/v1/suppliers/{created.Profile.Id}")).StatusCode
        );
    }

    [Fact]
    public async Task Activity_AggregatesRealRequestsAndBilateralCompletionsWithoutExposingBuyerDetails()
    {
        var account = await Account();
        using var client = account.Client;
        var response = await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique()));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var saved = (await response.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        var now = DateTimeOffset.UtcNow;
        var buyerAccount = await Account("Buyer");
        using var buyerClient = buyerAccount.Client;
        var otherBuyerAccount = await Account("Buyer");
        using var otherBuyerClient = otherBuyerAccount.Client;
        var repeatBuyer = buyerAccount.Session.User.Id;
        var otherBuyer = otherBuyerAccount.Session.User.Id;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var owner = await db
                .SellerProfiles.Where(p => p.Id == saved.Profile.Id)
                .Select(p => p.OwnerUserId)
                .SingleAsync();
            (await db.Users.SingleAsync(user => user.Id == repeatBuyer)).CompanyName = "Returning customer company";
            (await db.Users.SingleAsync(user => user.Id == otherBuyer)).CompanyName = "Other customer company";
            VYGO.Api.Features.Trade.Models.Rfq Request(
                Guid buyer,
                string status,
                int daysAgo,
                bool both = true,
                string kind = "Quotation"
            )
            {
                var rfq = new VYGO.Api.Features.Trade.Models.Rfq
                {
                    SellerProfileId = saved.Profile.Id,
                    BuyerId = buyer,
                    BuyerName = "Private buyer name",
                    SellerName = saved.Profile.DisplayName,
                    Subject = "Private subject",
                    Message = "Private message",
                    RequestKey = Guid.NewGuid(),
                    Kind = kind,
                    Status = status,
                    CreatedAt = now.AddDays(-daysAgo),
                    UpdatedAt = now.AddDays(-daysAgo),
                };
                if (status == "Completed")
                {
                    rfq.Events.Add(
                        new()
                        {
                            ActorId = buyer,
                            ActorRole = "Buyer",
                            Action = "ConfirmFulfillment",
                            CreatedAt = rfq.UpdatedAt,
                        }
                    );
                    if (both)
                        rfq.Events.Add(
                            new()
                            {
                                ActorId = owner,
                                ActorRole = "Seller",
                                Action = "ConfirmFulfillment",
                                CreatedAt = rfq.UpdatedAt,
                            }
                        );
                }
                return rfq;
            }
            db.Rfqs.AddRange(
                Request(repeatBuyer, "Completed", 1),
                Request(repeatBuyer, "Completed", 2),
                Request(otherBuyer, "Submitted", 3),
                Request(otherBuyer, "Completed", 4, both: false),
                Request(otherBuyer, "Completed", 100),
                Request(repeatBuyer, "Completed", 1, kind: "Sample")
            );
            await db.SaveChangesAsync();
        }
        using var guest = factory.NewClient();
        var result = await guest.GetAsync($"/api/v1/suppliers/{saved.Profile.Id}");
        Assert.Equal(HttpStatusCode.OK, result.StatusCode);
        var body = await result.Content.ReadAsStringAsync();
        var activity = JsonSerializer
            .Deserialize<SupplierResponse>(body, new JsonSerializerOptions(JsonSerializerDefaults.Web))!
            .Activity!;
        Assert.Equal(4, activity.RecentInquiryCount);
        Assert.Equal(3, activity.CompletedCount);
        Assert.Equal(2, activity.Customers.Count);
        Assert.Equal("Returning customer company", activity.Customers[0].Name);
        Assert.Equal(2, activity.Customers[0].CompletedCount);
        Assert.Equal(now.AddDays(-1), activity.Customers[0].LastCompletedAt);
        Assert.Equal("Other customer company", activity.Customers[1].Name);
        Assert.Equal(1, activity.Customers[1].CompletedCount);
        Assert.Equal(new[] { now.AddDays(-1), now.AddDays(-2), now.AddDays(-100) }, activity.RecentCompletions);
        Assert.DoesNotContain("Private buyer name", body);
        Assert.DoesNotContain("Private subject", body);
        Assert.DoesNotContain("Private message", body);
        Assert.DoesNotContain(repeatBuyer.ToString(), body);
        var current = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!;
        await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(saved.Profile.DisplayName, publish: false, version: current.Version)
        );
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await guest.GetAsync($"/api/v1/suppliers/{saved.Profile.Id}")).StatusCode
        );
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Activity_CountsCompletedOrdersWithoutDoubleCountingLegacyRfqs(bool publicBuyerProfile)
    {
        var seller = await Account();
        using var client = seller.Client;
        var response = await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique()));
        var saved = (await response.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        var buyer = await Account("Buyer");
        using var buyerClient = buyer.Client;
        var now = DateTimeOffset.UtcNow;
        const string logo = "data:image/jpeg;base64,/9j/2Q==";
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            (await db.Users.SingleAsync(x => x.Id == buyer.Session.User.Id)).CompanyName = "Order customer company";
            db.OnboardingRecords.Add(
                new()
                {
                    OwnerId = buyer.Session.User.Id,
                    Role = "Buyer",
                    Completed = true,
                    DraftJson = JsonSerializer.Serialize(
                        new
                        {
                            profile = new
                            {
                                companyName = "Full legal customer company name",
                                contactEmail = "private-customer@example.test",
                            },
                        }
                    ),
                }
            );
            db.SellerProfiles.Add(
                new()
                {
                    OwnerUserId = buyer.Session.User.Id,
                    DisplayName = "Short storefront name",
                    AvatarDataUrl = logo,
                    Status = publicBuyerProfile ? SellerProfileStatus.Published : SellerProfileStatus.Draft,
                }
            );
            var rfq = new VYGO.Api.Features.Trade.Models.Rfq
            {
                SellerProfileId = saved.Profile.Id,
                BuyerId = buyer.Session.User.Id,
                Kind = "Quotation",
                Status = "Completed",
                RequestKey = Guid.NewGuid(),
                CreatedAt = now.AddDays(-10),
                UpdatedAt = now.AddDays(-1),
            };
            rfq.Events.Add(
                new()
                {
                    ActorId = buyer.Session.User.Id,
                    ActorRole = "Buyer",
                    Action = "ConfirmFulfillment",
                }
            );
            rfq.Events.Add(
                new()
                {
                    ActorId = seller.Session.User.Id,
                    ActorRole = "Seller",
                    Action = "ConfirmFulfillment",
                }
            );
            db.Rfqs.Add(rfq);
            VYGO.Api.Features.Trade.Models.SalesDocument Document(
                string number,
                string state,
                DateTimeOffset? completedAt,
                string kind = "Order"
            ) =>
                new()
                {
                    OrganizationId = seller.Session.User.Id,
                    BuyerId = buyer.Session.User.Id,
                    SellerProfileId = saved.Profile.Id,
                    RfqId = rfq.Id,
                    Kind = kind,
                    Number = number,
                    State = state,
                    CompletedAt = completedAt,
                    BuyerName = "Private order buyer",
                    Notes = "Private order notes",
                };
            var first = Document("ORDER-1", "Closed", now.AddDays(-3));
            var second = Document("ORDER-2", "Closed", now.AddDays(-2));
            var unpaid = Document("UNPAID", "Closed", now);
            var policy = new VYGO.Api.Features.Trade.Models.MarketplaceCommissionPolicy
            {
                SellerId = seller.Session.User.Id,
                CreatedBy = seller.Session.User.Id,
            };
            db.Add(policy);
            foreach (var order in new[] { first, second, unpaid })
                db.Add(
                    new VYGO.Api.Features.Trade.Models.MarketplaceCommissionAccount
                    {
                        OrderId = order.Id,
                        PolicyId = policy.Id,
                        Charge = 100,
                    }
                );
            foreach (var order in new[] { first, second })
                db.Add(
                    new VYGO.Api.Features.Trade.Models.MarketplaceCommissionReceipt
                    {
                        OrderId = order.Id,
                        ActorId = seller.Session.User.Id,
                        Amount = 100,
                        Reference = order.Number,
                        Issuer = seller.Session.User.Id.ToString(),
                    }
                );
            db.AddRange(
                first,
                second,
                unpaid,
                Document("NO-POLICY", "Closed", now),
                Document("CLOSED-ONLY", "Closed", null),
                Document("PENDING", "Accepted", null),
                Document("CANCELLED", "Cancelled", now),
                Document("QUOTATION", "Closed", now, "Quotation")
            );
            await db.SaveChangesAsync();
        }
        using var guest = factory.NewClient();
        var result = await guest.GetAsync($"/api/v1/suppliers/{saved.Profile.Id}");
        Assert.Equal(HttpStatusCode.OK, result.StatusCode);
        var body = await result.Content.ReadAsStringAsync();
        var activity = JsonSerializer
            .Deserialize<SupplierResponse>(body, new JsonSerializerOptions(JsonSerializerDefaults.Web))!
            .Activity!;
        Assert.Equal(1, activity.RecentInquiryCount);
        Assert.Equal(2, activity.CompletedCount);
        var customer = Assert.Single(activity.Customers);
        Assert.Equal("Full legal customer company name", customer.Name);
        Assert.Equal(publicBuyerProfile ? logo : null, customer.AvatarDataUrl);
        Assert.Equal(2, customer.CompletedCount);
        Assert.Equal(now.AddDays(-2), customer.LastCompletedAt);
        Assert.Equal(new[] { now.AddDays(-2), now.AddDays(-3) }, activity.RecentCompletions);
        Assert.DoesNotContain("Private order", body);
        Assert.DoesNotContain("private-customer@example.test", body);
    }

    [Fact]
    public async Task Activity_ReturnsZeroCountsForSupplierWithoutTradingHistory()
    {
        var account = await Account();
        using var client = account.Client;
        var response = await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique()));
        var saved = (await response.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        using var guest = factory.NewClient();
        var published = (await guest.GetFromJsonAsync<SupplierResponse>($"/api/v1/suppliers/{saved.Profile.Id}"))!;
        Assert.Equal(0, published.Activity!.RecentInquiryCount);
        Assert.Equal(0, published.Activity.CompletedCount);
        Assert.Empty(published.Activity.Customers);
        Assert.Empty(published.Activity.RecentCompletions);
    }

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("data:text/html,test")]
    [InlineData("https://user:password@example.test/report")]
    public async Task Storefront_RejectsUnsafePublicEvidence(string url)
    {
        var account = await Account();
        using var client = account.Client;
        foreach (
            var content in new StorefrontContent[]
            {
                new()
                {
                    Experiences =
                    [
                        new()
                        {
                            Title = "Case",
                            Description = "Delivery evidence",
                            EvidenceUrl = url,
                        },
                    ],
                },
                new()
                {
                    QualityReports =
                    [
                        new()
                        {
                            Name = "Report",
                            Laboratory = "Lab",
                            Scope = "Rice",
                            ReportUrl = url,
                        },
                    ],
                },
            }
        )
            Assert.Equal(
                HttpStatusCode.BadRequest,
                (
                    await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique(), storefront: content))
                ).StatusCode
            );
    }

    [Fact]
    public async Task Storefront_RejectsInvalidCapacityAndFutureEvidenceDates()
    {
        var account = await Account();
        using var client = account.Client;
        foreach (
            var content in new StorefrontContent[]
            {
                new() { Capacities = [new() { ProductGroup = "Rice", MonthlyTons = 0 }] },
                new() { Capacities = [new() { ProductGroup = " ", MonthlyTons = 5 }] },
                new()
                {
                    Capacities = Enumerable
                        .Range(0, 17)
                        .Select(_ => new StorefrontCapacity { ProductGroup = "Rice", MonthlyTons = 5 })
                        .ToArray(),
                },
                new()
                {
                    Experiences =
                    [
                        new()
                        {
                            Title = "Case",
                            Description = "Delivery",
                            DeliveredOn = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(10)),
                        },
                    ],
                },
                new()
                {
                    QualityReports =
                    [
                        new()
                        {
                            Name = "Report",
                            Laboratory = "Lab",
                            Scope = "Rice",
                            ReportUrl = "https://example.test/report",
                            TestedOn = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(10)),
                        },
                    ],
                },
            }
        )
            Assert.Equal(
                HttpStatusCode.BadRequest,
                (
                    await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique(), storefront: content))
                ).StatusCode
            );
    }

    [Theory]
    [InlineData("javascript:alert(1)", null)]
    [InlineData("https://example.test", "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")]
    [InlineData("https://example.test", "data:image/jpeg;base64,bm90LWFuLWltYWdl")]
    public async Task Storefront_RejectsUnsafeLinksAndFakeImages(string website, string? cover)
    {
        var account = await Account();
        using var client = account.Client;
        var response = await client.PostAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(Unique(), storefront: new() { Website = website, CoverDataUrl = cover })
        );
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/v1/seller/profile")).StatusCode);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Storefront_PrefillsCompletedOnboardingWithoutOverwritingEditsOrPublishingBeforeSave(
        bool contactAlreadyPrefilled
    )
    {
        var account = await Account();
        using var client = account.Client;
        var name = Unique();
        var created = await client.PostAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(
                name,
                storefront: new()
                {
                    Website = "https://storefront.example.test",
                    OnboardingContactPrefilled = contactAlreadyPrefilled,
                }
            )
        );
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var original = (await created.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var ownerId = await db
                .SellerProfiles.Where(x => x.Id == original.Profile.Id)
                .Select(x => x.OwnerUserId)
                .SingleAsync();
            db.OnboardingRecords.Add(
                new VYGO.Api.Features.Onboarding.Models.OnboardingRecord
                {
                    OwnerId = ownerId,
                    Role = "Seller",
                    Completed = true,
                    UpdatedAt = DateTimeOffset.UtcNow,
                    DraftJson = JsonSerializer.Serialize(
                        new
                        {
                            company = new
                            {
                                taxId = "0312345678",
                                businessType = "limited",
                                foundedYear = "2006",
                                address = "Địa chỉ đã khai báo",
                                contactEmail = "onboarding@example.test",
                                website = "https://onboarding.example.test",
                            },
                        }
                    ),
                }
            );
            await db.SaveChangesAsync();
        }
        var own = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!;
        var content = own.Profile.Storefront!;
        Assert.Equal(contactAlreadyPrefilled ? (int?)null : 2006, content.FoundedYear);
        Assert.Equal(contactAlreadyPrefilled ? "" : "Địa chỉ đã khai báo", content.Address);
        Assert.Equal(contactAlreadyPrefilled ? null : "onboarding@example.test", content.Email);
        Assert.Equal("0312345678", content.TaxId);
        Assert.Equal("Công ty TNHH", content.LegalForm);
        Assert.True(content.OnboardingLegalPrefilled);
        Assert.Equal("https://storefront.example.test", content.Website);
        Assert.True(content.OnboardingContactPrefilled);
        Assert.Equal("", content.ContactName);
        Assert.Equal("", content.Phone);
        Assert.Equal("", content.WorkingHours);
        using var guest = factory.NewClient();
        var published = (await guest.GetFromJsonAsync<SupplierResponse>($"/api/v1/suppliers/{own.Profile.Id}"))!;
        Assert.Null(published.Storefront!.FoundedYear);
        Assert.Equal("", published.Storefront.Address);
        Assert.Null(published.Storefront.Email);
        Assert.Equal("", published.Storefront.TaxId);
        Assert.Equal("", published.Storefront.LegalForm);
        var saved = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, version: own.Version, storefront: content)
        );
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        own = (await saved.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        published = (await guest.GetFromJsonAsync<SupplierResponse>($"/api/v1/suppliers/{own.Profile.Id}"))!;
        Assert.Equal(content.FoundedYear, published.Storefront!.FoundedYear);
        Assert.Equal(content.Address, published.Storefront.Address);
        Assert.Equal(content.TaxId, published.Storefront.TaxId);
        Assert.Equal(content.LegalForm, published.Storefront.LegalForm);
        content.Address = "";
        content.Email = null;
        content.FoundedYear = null;
        content.TaxId = "";
        content.LegalForm = "";
        var cleared = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, version: own.Version, storefront: content)
        );
        Assert.Equal(HttpStatusCode.OK, cleared.StatusCode);
        var reloaded = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!
            .Profile
            .Storefront!;
        Assert.Equal("", reloaded.Address);
        Assert.Null(reloaded.Email);
        Assert.Null(reloaded.FoundedYear);
        Assert.Equal("", reloaded.TaxId);
        Assert.Equal("", reloaded.LegalForm);
        Assert.Equal(content.Website, reloaded.Website);
    }

    [Fact]
    public async Task StorefrontYoutube_PersistsPublishesAndRemovesLink()
    {
        var account = await Account();
        using var client = account.Client;
        var name = Unique();
        var created = await client.PostAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, storefront: new() { YoutubeUrl = "https://youtu.be/M7lc1UVf-VE?si=abc" })
        );
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var own = (await created.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        using var guest = factory.NewClient();
        var published = (await guest.GetFromJsonAsync<SupplierResponse>($"/api/v1/suppliers/{own.Profile.Id}"))!;
        Assert.Equal("https://www.youtube.com/watch?v=M7lc1UVf-VE", published.Storefront!.YoutubeUrl);
        Assert.Null(published.Storefront.VideoAssetId);
        var invalid = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(
                name,
                version: own.Version,
                storefront: new() { YoutubeUrl = "https://youtube.com.evil.test/watch?v=M7lc1UVf-VE" }
            )
        );
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        var both = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(
                name,
                version: own.Version,
                storefront: new() { YoutubeUrl = published.Storefront.YoutubeUrl, VideoAssetId = Guid.NewGuid() }
            )
        );
        Assert.Equal(HttpStatusCode.BadRequest, both.StatusCode);
        var removed = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, version: own.Version, storefront: new())
        );
        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        Assert.Null(
            (await guest.GetFromJsonAsync<SupplierResponse>($"/api/v1/suppliers/{own.Profile.Id}"))!
                .Storefront!
                .YoutubeUrl
        );
    }

    [Fact]
    public async Task StorefrontVideo_PersistsChecksOwnershipAndFollowsPublication()
    {
        var account = await Account();
        using var client = account.Client;
        var name = Unique();
        var created = await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(name, publish: false));
        var own = (await created.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        // Exercise asset transport with an MP4 container header; decoding is browser-dependent.
        byte[] bytes =
        [
            0,
            0,
            0,
            24,
            102,
            116,
            121,
            112,
            105,
            115,
            111,
            109,
            0,
            0,
            0,
            0,
            105,
            115,
            111,
            109,
            109,
            112,
            52,
            50,
        ];
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(bytes), "file", "introduction.mp4");
        form.Add(new StringContent("video"), "kind");
        var uploaded = await client.PostAsync("/api/v1/seller/product-assets", form);
        Assert.Equal(HttpStatusCode.OK, uploaded.StatusCode);
        var asset = (
            await uploaded.Content.ReadFromJsonAsync<VYGO.Api.Features.Catalog.Contracts.ProductAssetResponse>()
        )!;
        var content = new StorefrontContent { VideoAssetId = asset.Id };
        var updated = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, publish: false, version: own.Version, storefront: content)
        );
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        own = (await updated.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        Assert.Equal(asset.Id, own.Profile.Storefront!.VideoAssetId);
        using var guest = factory.NewClient();
        var url = $"/api/v1/suppliers/{own.Profile.Id}/video";
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(url)).StatusCode);

        var other = await Account();
        using var otherClient = other.Client;
        var stolen = await otherClient.PostAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(Unique(), storefront: content)
        );
        Assert.Equal(HttpStatusCode.BadRequest, stolen.StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await otherClient.GetAsync($"/api/v1/seller/product-assets/{asset.Id}")).StatusCode
        );
        var missing = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, version: own.Version, storefront: new() { VideoAssetId = Guid.NewGuid() })
        );
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);

        updated = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, version: own.Version, storefront: content)
        );
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        own = (await updated.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        var playback = await guest.GetAsync(url);
        Assert.Equal(HttpStatusCode.OK, playback.StatusCode);
        Assert.Equal("video/mp4", playback.Content.Headers.ContentType!.MediaType);
        Assert.Equal(bytes, await playback.Content.ReadAsByteArrayAsync());
        using var range = new HttpRequestMessage(HttpMethod.Get, url);
        range.Headers.Range = new RangeHeaderValue(0, 7);
        var partial = await guest.SendAsync(range);
        Assert.Equal(HttpStatusCode.PartialContent, partial.StatusCode);
        Assert.Equal(bytes[..8], await partial.Content.ReadAsByteArrayAsync());

        updated = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, publish: false, version: own.Version, storefront: content)
        );
        own = (await updated.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(url)).StatusCode);
        updated = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, version: own.Version, storefront: new())
        );
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        Assert.Null(
            (await updated.Content.ReadFromJsonAsync<SellerProfileResponse>())!.Profile.Storefront!.VideoAssetId
        );
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(url)).StatusCode);
    }

    [Fact]
    public async Task CompanyAvatar_PersistsAndIsPublic_AndCanBeRemoved()
    {
        var account = await Account();
        using var client = account.Client;
        const string avatar =
            "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAgACADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDiqKKK+aPjwooooAKKKKACiiigD//Z";
        var name = Unique();
        var response = await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(name, avatar: avatar));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = (await response.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        Assert.StartsWith("data:image/jpeg;base64,", created.Profile.AvatarDataUrl);
        var own = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!;
        Assert.Equal(created.Profile.AvatarDataUrl, own.Profile.AvatarDataUrl);
        using var guest = factory.NewClient();
        var published = (await guest.GetFromJsonAsync<SupplierResponse>($"/api/v1/suppliers/{created.Profile.Id}"))!;
        Assert.Equal(own.Profile.AvatarDataUrl, published.AvatarDataUrl);
        var removed = await client.PutAsJsonAsync("/api/v1/seller/profile", Profile(name, version: own.Version));
        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        Assert.Null(
            (await guest.GetFromJsonAsync<SupplierResponse>($"/api/v1/suppliers/{created.Profile.Id}"))!.AvatarDataUrl
        );
    }

    [Theory]
    [InlineData("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")]
    [InlineData("https://example.test/logo.jpg")]
    [InlineData("data:image/jpeg;base64,invalid!")]
    [InlineData("data:image/jpeg;base64,bm90LWFuLWltYWdl")]
    public async Task CompanyAvatar_RejectsInvalidImages(string avatar)
    {
        var account = await Account();
        using var client = account.Client;
        var response = await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique(), avatar: avatar));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/v1/seller/profile")).StatusCode);
    }

    [Fact]
    public async Task GuestAndBuyer_CannotCreateSellerProfile()
    {
        using var guest = factory.NewClient();
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await guest.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique()))).StatusCode
        );
        var buyer = await Account("Buyer");
        using var client = buyer.Client;
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique()))).StatusCode
        );
    }

    [Fact]
    public async Task PublishedSeller_IsPublic_L0_AndDoesNotLeakPrivateIdentity()
    {
        var account = await Account();
        using var client = account.Client;
        var response = await client.PostAsJsonAsync(
            "/api/v1/seller/profile",
            new
            {
                displayName = Unique(),
                sellerType = "Company",
                province = "Đắk Lắk",
                descriptionVi = "Đơn vị cung ứng nông sản do người bán tự khai thông tin.",
                categories = new[] { "coffee" },
                markets = new[] { "EU" },
                isPublished = true,
                trustLevel = 3,
                verifiedAt = DateTimeOffset.UtcNow,
                ownerUserId = Guid.NewGuid(),
            }
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = (await response.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        Assert.Equal(0, created.Profile.TrustLevel);
        Assert.Null(created.Profile.VerifiedAt);
        using var guest = factory.NewClient();
        var detail = await guest.GetAsync($"/api/v1/suppliers/{created.Profile.Id}");
        Assert.Equal(HttpStatusCode.OK, detail.StatusCode);
        var json = await detail.Content.ReadAsStringAsync();
        foreach (var field in new[] { "ownerUserId", "password", "rowVersion", "securityStamp" })
            Assert.DoesNotContain(field, json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(account.Session.User.Email, json, StringComparison.OrdinalIgnoreCase);
        Assert.Null((await detail.Content.ReadFromJsonAsync<SupplierResponse>())!.Storefront!.Email);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        Assert.Equal(account.Session.User.Id, (await db.SellerProfiles.FindAsync(created.Profile.Id))!.OwnerUserId);
    }

    [Fact]
    public async Task DraftPublishAndUnpublish_ControlPublicVisibility()
    {
        var account = await Account();
        using var client = account.Client;
        var name = Unique();
        var result = await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(name, false));
        var draft = (await result.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        using var guest = factory.NewClient();
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await guest.GetAsync($"/api/v1/suppliers/{draft.Profile.Id}")).StatusCode
        );
        Assert.Equal(0, (await guest.GetFromJsonAsync<SupplierPage>($"/api/v1/suppliers?q={name}"))!.TotalCount);
        var publishedResponse = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, true, draft.Version)
        );
        Assert.Equal(HttpStatusCode.OK, publishedResponse.StatusCode);
        var published = (await publishedResponse.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        Assert.Equal(HttpStatusCode.OK, (await guest.GetAsync($"/api/v1/suppliers/{draft.Profile.Id}")).StatusCode);
        Assert.Equal(1, (await guest.GetFromJsonAsync<SupplierPage>($"/api/v1/suppliers?q={name}"))!.TotalCount);
        Assert.Equal(
            HttpStatusCode.OK,
            (await client.PutAsJsonAsync("/api/v1/seller/profile", Profile(name, false, published.Version))).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await guest.GetAsync($"/api/v1/suppliers/{draft.Profile.Id}")).StatusCode
        );
    }

    [Fact]
    public async Task Search_IsAccentInsensitive_AndCombinesCategoryMarketAndTrust()
    {
        var account = await Account();
        using var client = account.Client;
        var name = $"{Unique()} Cà phê Đắk Lắk";
        Assert.Equal(
            HttpStatusCode.Created,
            (await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(name))).StatusCode
        );
        using var guest = factory.NewClient();
        var query = Uri.EscapeDataString(name.Replace("Cà phê Đắk Lắk", "ca phe dak lak"));
        var matched = (
            await guest.GetFromJsonAsync<SupplierPage>(
                $"/api/v1/suppliers?q={query}&category=coffee&market=EU&level=0&type=Cooperative"
            )
        )!;
        Assert.Single(matched.Items);
        var different = (await guest.GetFromJsonAsync<SupplierPage>($"/api/v1/suppliers?q={query}&category=rice"))!;
        Assert.Empty(different.Items);
    }

    [Fact]
    public async Task StaleUpdate_Is409_AndCannotOverwriteCurrentProfile()
    {
        var account = await Account();
        using var client = account.Client;
        var created = (
            await (
                await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique()))
            ).Content.ReadFromJsonAsync<SellerProfileResponse>()
        )!;
        var newName = Unique();
        var updated = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(newName, version: created.Version, categories: ["rice"])
        );
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (
                await client.PutAsJsonAsync(
                    "/api/v1/seller/profile",
                    Profile("Overwrite attempt", version: created.Version)
                )
            ).StatusCode
        );
        var current = (await client.GetFromJsonAsync<SellerProfileResponse>("/api/v1/seller/profile"))!;
        Assert.Equal(newName, current.Profile.DisplayName);
        Assert.Equal("rice", Assert.Single(current.Profile.Categories).Code);
    }

    [Fact]
    public async Task OneProfilePerSeller_AndOwnEndpointDoesNotReturnAnotherSeller()
    {
        var first = await Account();
        using var client = first.Client;
        var created = (
            await (
                await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique()))
            ).Content.ReadFromJsonAsync<SellerProfileResponse>()
        )!;
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique()))).StatusCode
        );
        var second = await Account();
        using var secondClient = second.Client;
        Assert.Equal(HttpStatusCode.NotFound, (await secondClient.GetAsync("/api/v1/seller/profile")).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (
                await secondClient.PutAsJsonAsync(
                    "/api/v1/seller/profile",
                    Profile("Injected owner", version: created.Version)
                )
            ).StatusCode
        );
    }

    [Theory]
    [InlineData("page=0")]
    [InlineData("pageSize=100")]
    [InlineData("level=9")]
    [InlineData("sort=unknown")]
    public async Task InvalidQuery_IsRejected(string query)
    {
        using var guest = factory.NewClient();
        Assert.Equal(HttpStatusCode.BadRequest, (await guest.GetAsync($"/api/v1/suppliers?{query}")).StatusCode);
    }

    [Fact]
    public async Task InvalidCategoryAndNegativeCapacity_AreRejected()
    {
        var account = await Account();
        using var client = account.Client;
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique(), categories: ["unknown"]))
            ).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await client.PostAsJsonAsync(
                    "/api/v1/seller/profile",
                    new
                    {
                        displayName = Unique(),
                        province = "Đắk Lắk",
                        sellerType = "Farmer",
                        descriptionVi = "Giới thiệu vùng trồng nông sản đủ thông tin.",
                        categories = new[] { "coffee" },
                        monthlyCapacityTons = -5,
                    }
                )
            ).StatusCode
        );
    }

    [Fact]
    public async Task Facets_CountOnlyPublishedProfiles()
    {
        var account = await Account();
        using var client = account.Client;
        var province = Unique();
        var saved = (
            await (
                await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(Unique(), false, province: province))
            ).Content.ReadFromJsonAsync<SellerProfileResponse>()
        )!;
        using var guest = factory.NewClient();
        Assert.DoesNotContain(
            (await guest.GetFromJsonAsync<SupplierFilterOptions>("/api/v1/suppliers/filters"))!.Provinces,
            x => x.Value == province
        );
        Assert.Equal(
            HttpStatusCode.OK,
            (
                await client.PutAsJsonAsync(
                    "/api/v1/seller/profile",
                    Profile(Unique(), true, saved.Version, province: province)
                )
            ).StatusCode
        );
        var facets = (await guest.GetFromJsonAsync<SupplierFilterOptions>("/api/v1/suppliers/filters"))!;
        Assert.Equal(1, Assert.Single(facets.Provinces, x => x.Value == province).Count);
    }

    [Fact]
    public async Task CategoryGroup_CountsDistinctPublishedSuppliers_AndMatchesUnionOfChildren()
    {
        using var guest = factory.NewClient();
        var before = (await guest.GetFromJsonAsync<SupplierFilterOptions>("/api/v1/suppliers/filters"))!;
        var groupBefore = Assert.Single(before.CategoryGroups);
        Assert.Equal("agriculture-food", groupBefore.Code);
        Assert.Equal(before.Categories.Select(x => x.Code).Order(), groupBefore.CategoryCodes.Order());
        var account = await Account();
        using var client = account.Client;
        var name = Unique();
        string[] categories = ["coffee", "rice", "seafood"];
        var draft = (
            await (
                await client.PostAsJsonAsync("/api/v1/seller/profile", Profile(name, false, categories: categories))
            ).Content.ReadFromJsonAsync<SellerProfileResponse>()
        )!;
        var withDraft = (await guest.GetFromJsonAsync<SupplierFilterOptions>("/api/v1/suppliers/filters"))!;
        Assert.Equal(groupBefore.Count, Assert.Single(withDraft.CategoryGroups).Count);
        var publish = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            Profile(name, true, draft.Version, categories)
        );
        Assert.Equal(HttpStatusCode.OK, publish.StatusCode);
        var published = (await publish.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
        var after = (await guest.GetFromJsonAsync<SupplierFilterOptions>("/api/v1/suppliers/filters"))!;
        Assert.Equal(groupBefore.Count + 1, Assert.Single(after.CategoryGroups).Count);
        foreach (var code in categories)
            Assert.Equal(
                before.Categories.Single(x => x.Code == code).Count + 1,
                after.Categories.Single(x => x.Code == code).Count
            );
        var selectedChildren = string.Join(
            "&",
            groupBefore.CategoryCodes.Select(code => $"category={Uri.EscapeDataString(code)}")
        );
        var matches = (await guest.GetFromJsonAsync<SupplierPage>($"/api/v1/suppliers?q={name}&{selectedChildren}"))!;
        Assert.Equal(1, matches.TotalCount);
        Assert.Equal(draft.Profile.Id, Assert.Single(matches.Items).Id);
        Assert.Equal(
            HttpStatusCode.OK,
            (
                await client.PutAsJsonAsync(
                    "/api/v1/seller/profile",
                    Profile(name, false, published.Version, categories)
                )
            ).StatusCode
        );
        Assert.Equal(
            groupBefore.Count,
            Assert
                .Single(
                    (await guest.GetFromJsonAsync<SupplierFilterOptions>("/api/v1/suppliers/filters"))!.CategoryGroups
                )
                .Count
        );
    }

    [Fact]
    public async Task PagingAndTrustSort_AreStable_AndCountAllMatches()
    {
        var prefix = Unique();
        var first = await Account();
        using var firstClient = first.Client;
        await firstClient.PostAsJsonAsync("/api/v1/seller/profile", Profile(prefix + " A"));
        var second = await Account();
        using var secondClient = second.Client;
        var secondProfile = (
            await (
                await secondClient.PostAsJsonAsync("/api/v1/seller/profile", Profile(prefix + " Z"))
            ).Content.ReadFromJsonAsync<SellerProfileResponse>()
        )!;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            await db
                .SellerProfiles.Where(x => x.Id == secondProfile.Profile.Id)
                .ExecuteUpdateAsync(setters =>
                    setters.SetProperty(x => x.TrustLevel, 2).SetProperty(x => x.VerifiedAt, DateTimeOffset.UtcNow)
                );
        }
        using var guest = factory.NewClient();
        var one = (await guest.GetFromJsonAsync<SupplierPage>($"/api/v1/suppliers?q={prefix}&pageSize=1&page=1"))!;
        var two = (await guest.GetFromJsonAsync<SupplierPage>($"/api/v1/suppliers?q={prefix}&pageSize=1&page=2"))!;
        Assert.Equal(2, one.TotalCount);
        Assert.Equal(2, one.TotalPages);
        Assert.Equal(secondProfile.Profile.Id, Assert.Single(one.Items).Id);
        Assert.NotEqual(one.Items[0].Id, Assert.Single(two.Items).Id);
        var byName = (await guest.GetFromJsonAsync<SupplierPage>($"/api/v1/suppliers?q={prefix}&sort=name-asc"))!;
        Assert.EndsWith(" A", byName.Items[0].DisplayName);
    }
}
