using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Trade.Contracts;
using VYGO.Api.Features.Trade.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

public sealed partial class CatalogTests
{
    private static async Task<ProductAssetResponse> Asset(HttpClient client, string kind, byte[] bytes)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(bytes), "file", "asset");
        form.Add(new StringContent(kind), "kind");
        var response = await client.PostAsync("/api/v1/seller/product-assets", form);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ProductAssetResponse>())!;
    }

    private static SaveProductRequest Detailed(ProductContent content, string? version = null) =>
        new()
        {
            NameVi = "Gạo có thông tin chi tiết",
            DescriptionVi = "Thông tin sản phẩm thực tế do nhà cung cấp khai báo.",
            CategoryCode = "rice",
            Unit = "kg",
            MinQuantity = 25,
            Content = content,
            ExpectedVersion = version,
        };

    [Fact]
    public async Task ProductContent_RoundTripsAndProtectsAssetOwnershipAndPublication()
    {
        var seller = await Account();
        using var client = seller.Client;
        await Profile(client);
        var photo = await Asset(client, "image", Photo);
        var document = await Asset(client, "document", "%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n%%EOF"u8.ToArray());
        var content = new ProductContent
        {
            Highlights = [new() { Vi = "Gạo vụ mới", En = "New harvest" }],
            Specifications = [new() { NameVi = "Độ ẩm", ValueVi = "14%" }],
            Media =
            [
                new()
                {
                    AssetId = photo.Id,
                    Kind = "image",
                    CaptionVi = "Ảnh lô hàng",
                    LotCode = "LOT-01",
                },
            ],
            Certificates =
            [
                new()
                {
                    AssetId = document.Id,
                    Name = "Phiếu kiểm nghiệm",
                    Issuer = "Phòng thử nghiệm",
                    Scope = "LOT-01",
                    IssuedOn = new(2026, 1, 1),
                    ExpiresOn = new(2027, 1, 1),
                },
            ],
            SamplesAvailable = true,
            SamplePolicy = new() { Vi = "Mẫu 500 g; phí vận chuyển theo thỏa thuận." },
            Payment = new() { Vi = "Theo hợp đồng" },
        };
        var item = await Create(client, Detailed(content));
        Assert.Equal("Gạo vụ mới", Assert.Single(item.Product.Content.Highlights).Vi);
        using var guest = factory.NewClient();
        var assetUrl = $"/api/v1/products/{item.Product.Id}/assets/{photo.Id}";
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(assetUrl)).StatusCode);
        Assert.Equal(
            HttpStatusCode.OK,
            (await client.GetAsync($"/api/v1/seller/product-assets/{document.Id}")).StatusCode
        );
        var other = await Account();
        using var outsider = other.Client;
        await Profile(outsider);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await outsider.GetAsync($"/api/v1/seller/product-assets/{document.Id}")).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await outsider.PostAsJsonAsync("/api/v1/seller/products", Detailed(content))).StatusCode
        );
        var published = (await (await Publish(client, item)).Content.ReadFromJsonAsync<OwnProductResponse>())!;
        var publicProduct = (await guest.GetFromJsonAsync<ProductResponse>($"/api/v1/products/{item.Product.Id}"))!;
        Assert.Equal("LOT-01", Assert.Single(publicProduct.Content.Media).LotCode);
        Assert.Equal("Theo hợp đồng", publicProduct.Content.Payment.Vi);
        Assert.Equal(HttpStatusCode.OK, (await guest.GetAsync(assetUrl)).StatusCode);
        var pdf = await guest.GetAsync($"/api/v1/products/{item.Product.Id}/assets/{document.Id}");
        Assert.Equal("application/pdf", pdf.Content.Headers.ContentType!.MediaType);
        Assert.Equal("attachment", pdf.Content.Headers.ContentDisposition!.DispositionType);
        var unrelated = await Asset(client, "image", Photo);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await guest.GetAsync($"/api/v1/products/{item.Product.Id}/assets/{unrelated.Id}")).StatusCode
        );
        Assert.Equal(HttpStatusCode.OK, (await Publish(client, published, false)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync(assetUrl)).StatusCode);
    }

    [Fact]
    public async Task ProductContent_RejectsInvalidDocumentsDatesLimitsAndMissingFields()
    {
        var seller = await Account();
        using var client = seller.Client;
        await Profile(client);
        using var bad = new MultipartFormDataContent();
        bad.Add(new ByteArrayContent("fake PDF"u8.ToArray()), "file", "fake.pdf");
        bad.Add(new StringContent("document"), "kind");
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.PostAsync("/api/v1/seller/product-assets", bad)).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await client.PostAsJsonAsync(
                    "/api/v1/seller/products",
                    Detailed(
                        new()
                        {
                            Highlights = Enumerable
                                .Range(0, 5)
                                .Select(_ => new ProductText { Vi = "Điểm nổi bật" })
                                .ToArray(),
                        }
                    )
                )
            ).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (
                await client.PostAsJsonAsync(
                    "/api/v1/seller/products",
                    Detailed(new() { Specifications = [new() { NameVi = "Độ ẩm" }] })
                )
            ).StatusCode
        );
        var pdf = await Asset(client, "document", "%PDF-1.4\n%%EOF"u8.ToArray());
        var invalidDate = new ProductContent
        {
            Certificates =
            [
                new()
                {
                    AssetId = pdf.Id,
                    Name = "Chứng từ",
                    Issuer = "Đơn vị cấp",
                    Scope = "Gạo",
                    IssuedOn = new(2027, 1, 1),
                    ExpiresOn = new(2026, 1, 1),
                },
            ],
        };
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.PostAsJsonAsync("/api/v1/seller/products", Detailed(invalidDate))).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.Created,
            (await client.PostAsJsonAsync("/api/v1/seller/products", Detailed(new()))).StatusCode
        );
    }

    [Fact]
    public async Task Reviews_PreserveLegacyCompletion_ButNewRfqCompletionIsDisabled_AndEnforceOwnership()
    {
        var seller = await Account();
        using var s = seller.Client;
        var profile = await Profile(s);
        var item = await Create(s);
        await Publish(s, item);
        var buyer = await Account("Buyer");
        using var b = buyer.Client;
        var outsider = await Account("Buyer");
        using var other = outsider.Client;
        Guid rfqId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var seededRfq = new Rfq
            {
                BuyerId = buyer.Owner,
                SellerProfileId = profile.Profile.Id,
                BuyerName = "Verified buyer",
                SellerName = "Seller",
                Subject = "Completed purchase",
                Message = "Purchase of this product",
                RequestKey = Guid.NewGuid(),
                RequestFingerprint = new('A', 64),
                Status = "Responded",
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow,
                ItemsJson = JsonSerializer.Serialize(
                    new[]
                    {
                        new RfqItemRequest
                        {
                            ProductId = item.Product.Id,
                            Name = "Coffee",
                            Quantity = 5,
                            Unit = "kg",
                        },
                    }
                ),
            };
            db.Rfqs.Add(seededRfq);
            await db.SaveChangesAsync();
            rfqId = seededRfq.Id;
        }
        var url = $"/api/v1/products/{item.Product.Id}";
        SaveProductReview Review(Guid[]? photos = null) =>
            new()
            {
                RfqId = rfqId,
                Quality = 5,
                Delivery = 4,
                Communication = 3,
                Comment = "Sản phẩm đúng quy cách, giao hàng đầy đủ.",
                Photos = photos ?? [],
            };
        Assert.Equal(HttpStatusCode.Forbidden, (await b.PostAsJsonAsync(url + "/reviews", Review())).StatusCode);
        Assert.Empty((await b.GetFromJsonAsync<ReviewEligibility[]>(url + "/review-eligibility"))!);
        var rfq = (await b.GetFromJsonAsync<RfqResponse>($"/api/v1/rfqs/{rfqId}"))!;
        var action = new
        {
            expectedVersion = rfq.Version,
            action = "ConfirmFulfillment",
            message = "Confirmed actual delivery is complete.",
        };
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await other.PostAsJsonAsync($"/api/v1/rfqs/{rfqId}/actions", action)).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.Gone,
            (await b.PostAsJsonAsync($"/api/v1/rfqs/{rfqId}/actions", action)).StatusCode
        );
        Assert.Equal(HttpStatusCode.Forbidden, (await b.PostAsJsonAsync(url + "/reviews", Review())).StatusCode);
        Assert.Equal(
            HttpStatusCode.Gone,
            (await s.PostAsJsonAsync($"/api/v1/rfqs/{rfqId}/actions", action)).StatusCode
        );
        // An already-completed historical record remains usable; no public endpoint can create this state now.
        using (var legacyScope = factory.Services.CreateScope())
            await legacyScope
                .ServiceProvider.GetRequiredService<VygoDbContext>()
                .Rfqs.Where(x => x.Id == rfqId)
                .ExecuteUpdateAsync(x => x.SetProperty(r => r.Status, "Completed"));
        Assert.Single((await b.GetFromJsonAsync<ReviewEligibility[]>(url + "/review-eligibility"))!);
        Assert.Equal(HttpStatusCode.Forbidden, (await other.PostAsJsonAsync(url + "/reviews", Review())).StatusCode);
        using var file = new MultipartFormDataContent();
        file.Add(new ByteArrayContent(Photo), "file", "review.png");
        var upload = await b.PostAsync(url + "/review-images", file);
        Assert.Equal(HttpStatusCode.OK, upload.StatusCode);
        var photo = (await upload.Content.ReadFromJsonAsync<ProductAssetResponse>())!;
        var saved = await b.PostAsJsonAsync(url + "/reviews", Review([photo.Id]));
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var review = (await saved.Content.ReadFromJsonAsync<ProductReviewResponse>())!;
        Assert.Equal(HttpStatusCode.Forbidden, (await b.PostAsJsonAsync(url + "/reviews", Review())).StatusCode);
        Assert.Empty((await b.GetFromJsonAsync<ReviewEligibility[]>(url + "/review-eligibility"))!);
        using var guest = factory.NewClient();
        var page = (await guest.GetFromJsonAsync<ProductReviewPage>(url + "/reviews"))!;
        Assert.Equal(1, page.TotalCount);
        Assert.Equal(4d, page.Average);
        Assert.Single(page.Items);
        Assert.Equal(HttpStatusCode.OK, (await guest.GetAsync(url + $"/assets/{photo.Id}")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (
                await other.PostAsJsonAsync(url + $"/reviews/{review.Id}/reply", new { message = "Fake reply" })
            ).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.OK,
            (
                await s.PostAsJsonAsync(
                    url + $"/reviews/{review.Id}/reply",
                    new { message = "Cảm ơn bạn đã phản hồi." }
                )
            ).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.Conflict,
            (
                await s.PostAsJsonAsync(url + $"/reviews/{review.Id}/reply", new { message = "Overwrite reply" })
            ).StatusCode
        );
        Assert.Equal(HttpStatusCode.BadRequest, (await guest.GetAsync(url + "/reviews?page=0")).StatusCode);
    }

    [Fact]
    public async Task RetiredSampleRequests_RejectCreation_PreserveHistory_AndNeverUnlockPurchaseReviews()
    {
        var seller = await Account();
        using var s = seller.Client;
        var profile = await Profile(s);
        var item = await Create(s, Detailed(new() { SamplesAvailable = false }));
        item = (await (await Publish(s, item)).Content.ReadFromJsonAsync<OwnProductResponse>())!;
        var buyer = await Account("Buyer");
        using var b = buyer.Client;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.OnboardingRecords.Add(
                new()
                {
                    OwnerId = buyer.Owner,
                    Role = "Buyer",
                    Completed = true,
                    DraftJson = "{}",
                    UpdatedAt = DateTimeOffset.UtcNow,
                }
            );
            await db.SaveChangesAsync();
        }
        var request = new CreateRfqRequest
        {
            Terms = new() { Destination = "Buyer sample warehouse" },
            SellerId = profile.Profile.Id,
            Kind = "Sample",
            RequestKey = Guid.NewGuid(),
            Subject = "Yêu cầu mẫu gạo",
            Message = "Vui lòng xác nhận lượng mẫu và phí vận chuyển.",
            Items =
            [
                new()
                {
                    ProductId = item.Product.Id,
                    Name = "Gạo",
                    Unit = "kg",
                    Quantity = 1,
                },
            ],
        };
        Assert.Equal(HttpStatusCode.Gone, (await b.PostAsJsonAsync("/api/v1/rfqs", request)).StatusCode);
        var update = await s.PutAsJsonAsync(
            $"/api/v1/seller/products/{item.Product.Id}",
            Detailed(new() { SamplesAvailable = true }, item.Version)
        );
        Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        Assert.Equal(HttpStatusCode.Gone, (await b.PostAsJsonAsync("/api/v1/rfqs", request)).StatusCode);
        Guid historical;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            var row = new VYGO.Api.Features.Trade.Models.Rfq
            {
                BuyerId = buyer.Owner,
                SellerProfileId = profile.Profile.Id,
                Kind = "Sample",
                Number = "SMP-LEGACY",
                Status = "Open",
                SubmittedAt = DateTimeOffset.UtcNow,
                RequestKey = Guid.NewGuid(),
                RequestFingerprint = new string('A', 64),
                Subject = request.Subject,
                Message = request.Message,
                ItemsJson = JsonSerializer.Serialize(request.Items),
                BuyerName = "Historical buyer",
                SellerName = "Historical seller",
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow,
            };
            db.Add(row);
            await db.SaveChangesAsync();
            historical = row.Id;
        }
        var rfq = (await b.GetFromJsonAsync<RfqResponse>($"/api/v1/rfqs/{historical}"))!;
        Assert.Equal("Sample", rfq.Kind);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (
                await b.PostAsJsonAsync(
                    $"/api/v1/rfqs/{rfq.Id}/actions",
                    new
                    {
                        expectedVersion = rfq.Version,
                        action = "Respond",
                        message = "Invalid role transition",
                    }
                )
            ).StatusCode
        );
        foreach (var (client, action) in new[] { (s, "Respond"), (b, "Close") })
        {
            var response = await client.PostAsJsonAsync(
                $"/api/v1/rfqs/{rfq.Id}/actions",
                new
                {
                    expectedVersion = rfq.Version,
                    action,
                    message = "Actual sample delivery confirmed.",
                }
            );
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            rfq = (await response.Content.ReadFromJsonAsync<RfqResponse>())!;
        }
        Assert.Equal("Closed", rfq.Status);
        Assert.Equal(
            HttpStatusCode.Gone,
            (
                await b.PostAsJsonAsync(
                    $"/api/v1/rfqs/{rfq.Id}/actions",
                    new
                    {
                        expectedVersion = rfq.Version,
                        action = "ConfirmFulfillment",
                        message = "Old completion is disabled.",
                    }
                )
            ).StatusCode
        );
        Assert.Empty(
            (await b.GetFromJsonAsync<ReviewEligibility[]>($"/api/v1/products/{item.Product.Id}/review-eligibility"))!
        );
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (
                await b.PostAsJsonAsync(
                    $"/api/v1/products/{item.Product.Id}/reviews",
                    new SaveProductReview
                    {
                        RfqId = rfq.Id,
                        Quality = 5,
                        Delivery = 5,
                        Communication = 5,
                        Comment = "Sample must not unlock a purchase review.",
                    }
                )
            ).StatusCode
        );
    }
}
