using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Contracts;
using VYGO.Api.Features.Catalog.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Features.Suppliers.Contracts;
using VYGO.Api.Features.Suppliers.Models;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

[Collection("Authentication")]
public sealed partial class CatalogTests(AuthApiFactory factory)
{
    private static readonly byte[] Photo = Convert.FromBase64String(
        "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAFElEQVR4nGMUybNhwAaYsIrSSQIAccoAytwzRwEAAAAASUVORK5CYII="
    );

    private async Task<(HttpClient Client, Guid Owner)> Account(string role = "Seller")
    {
        var client = factory.NewClient();
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        client.DefaultRequestHeaders.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        var response = await client.PostAsJsonAsync(
            "/api/v1/auth/register",
            new
            {
                displayName = "Catalog Test",
                companyName = "VYGO Catalog Test",
                email = $"{Guid.NewGuid():N}@example.test",
                password = "Vygo_Test!2026",
                role,
            }
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var auth = (await response.Content.ReadFromJsonAsync<AuthResponse>())!;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth.AccessToken);
        return (client, auth.User.Id);
    }

    private static SaveProductRequest Body(
        string name = "Cà phê nguyên chất",
        string? version = null,
        string unit = "kg",
        Guid? image = null,
        string category = "coffee",
        decimal moq = 5,
        decimal? capacity = 100,
        decimal? referencePrice = 45000
    ) =>
        new()
        {
            NameVi = name,
            NameEn = "Vietnamese coffee",
            DescriptionVi = "Cà phê từ vùng trồng Việt Nam, đóng gói và cung ứng theo thỏa thuận.",
            CategoryCode = category,
            Unit = unit,
            ReferencePrice = referencePrice,
            Currency = "VND",
            MinQuantity = moq,
            MonthlyCapacity = capacity,
            Markets = ["VN", "EU"],
            ImageId = image,
            ExpectedVersion = version,
        };

    private async Task<SellerProfileResponse> Profile(HttpClient client, bool published = true)
    {
        var response = await client.PostAsJsonAsync(
            "/api/v1/seller/profile",
            new SaveSellerProfileRequest
            {
                DisplayName = $"Catalog Seller {Guid.NewGuid():N}",
                Province = "Đắk Lắk",
                SellerType = "Company",
                DescriptionVi = "Gian hàng thử nghiệm catalog với thông tin sản phẩm nông sản Việt Nam.",
                Categories = ["coffee"],
                Markets = ["VN", "EU"],
                IsPublished = published,
            }
        );
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<SellerProfileResponse>())!;
    }

    private static async Task<OwnProductResponse> Create(HttpClient client, SaveProductRequest? body = null)
    {
        var response = await client.PostAsJsonAsync("/api/v1/seller/products", body ?? Body());
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<OwnProductResponse>())!;
    }

    private static Task<HttpResponseMessage> Publish(HttpClient client, OwnProductResponse item, bool visible = true) =>
        client.PostAsJsonAsync(
            $"/api/v1/seller/products/{item.Product.Id}/publication",
            new ProductPublicationRequest(visible, item.Version)
        );

    [Fact]
    public async Task PublicCatalog_MultipleCategories_ReturnsUnionBeforePagination_AndRejectsUnknownCodes()
    {
        var account = await Account();
        using var client = account.Client;
        var profile = await Profile(client);
        var coffee = await Create(client, Body("Multi category coffee"));
        var fruit = await Create(client, Body("Multi category fruit", category: "fruit"));
        var rice = await Create(client, Body("Multi category rice", category: "rice"));
        foreach (var item in new[] { coffee, fruit, rice })
            Assert.Equal(HttpStatusCode.OK, (await Publish(client, item)).StatusCode);
        using var guest = factory.NewClient();
        var url = $"/api/v1/products?sellerId={profile.Profile.Id}";
        var single = (await guest.GetFromJsonAsync<ProductPage>(url + "&category=coffee"))!;
        Assert.Equal(coffee.Product.Id, Assert.Single(single.Items).Id);
        var multiple = (await guest.GetFromJsonAsync<ProductPage>(url + "&category=coffee&category=fruit"))!;
        Assert.Equal(2, multiple.TotalCount);
        Assert.Equal(new[] { coffee.Product.Id, fruit.Product.Id }.Order(), multiple.Items.Select(p => p.Id).Order());
        var page = (
            await guest.GetFromJsonAsync<ProductPage>(url + "&category=coffee&category=fruit&pageSize=1&page=2")
        )!;
        Assert.Equal(2, page.TotalCount);
        Assert.Equal(2, page.TotalPages);
        Assert.Single(page.Items);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await guest.GetAsync(url + "&category=coffee&category=unknown")).StatusCode
        );
    }

    [Fact]
    public async Task OwnCatalogColumnFilters_CombineBeforePagination_AndValidateInput()
    {
        var account = await Account();
        using var client = account.Client;
        await Profile(client);
        for (var i = 0; i < 13; i++)
            await Create(client, Body($"Other product {i}"));
        var match = await Create(client, Body("Unique filter product", moq: 7, capacity: 80));
        var other = await Account();
        using var otherClient = other.Client;
        await Profile(otherClient);
        await Create(otherClient, Body("Unique filter product", moq: 7, capacity: 80));

        var date = match.Product.UpdatedAt.UtcDateTime.ToString("yyyy-MM-dd");
        var url =
            $"/api/v1/seller/products?name=Unique&category=coffee&minQuantity=7&referencePrice=45000&monthlyCapacity=80&updatedDate={date}&status=Draft";
        var result = (await client.GetFromJsonAsync<OwnProductPage>(url))!;
        Assert.Equal(1, result.TotalCount);
        Assert.Equal(1, result.TotalPages);
        Assert.Equal(match.Product.Id, Assert.Single(result.Items).Product.Id);
        Assert.Empty(
            (await client.GetFromJsonAsync<OwnProductPage>(url.Replace("minQuantity=7", "minQuantity=8")))!.Items
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.GetAsync("/api/v1/seller/products?referencePrice=-1")).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.GetAsync("/api/v1/seller/products?updatedDate=invalid")).StatusCode
        );
    }

    [Fact]
    public async Task CatalogWritesRequireSeller_AndProfile()
    {
        using var guest = factory.NewClient();
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await guest.PostAsJsonAsync("/api/v1/seller/products", Body())).StatusCode
        );
        var buyer = await Account("Buyer");
        using var buyerClient = buyer.Client;
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await buyerClient.PostAsJsonAsync("/api/v1/seller/products", Body())).StatusCode
        );
        var seller = await Account();
        using var client = seller.Client;
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await client.PostAsJsonAsync("/api/v1/seller/products", Body())).StatusCode
        );
    }

    [Fact]
    public async Task ProductLifecycle_RequiresPublishedStorefront_AndHidesDirectUrls()
    {
        var account = await Account();
        using var client = account.Client;
        var profile = await Profile(client, false);
        var item = await Create(client);
        using var guest = factory.NewClient();
        Assert.Equal("Draft", item.Status);
        Assert.Equal("Unpublished", item.Visibility);
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync($"/api/v1/products/{item.Product.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Publish(client, item)).StatusCode);
        var update = new SaveSellerProfileRequest
        {
            DisplayName = profile.Profile.DisplayName,
            Province = "Đắk Lắk",
            SellerType = "Company",
            DescriptionVi = profile.Profile.DescriptionVi,
            Categories = ["coffee"],
            IsPublished = true,
            ExpectedVersion = profile.Version,
        };
        var storefront = await client.PutAsJsonAsync("/api/v1/seller/profile", update);
        Assert.Equal(HttpStatusCode.OK, storefront.StatusCode);
        var published = (await (await Publish(client, item)).Content.ReadFromJsonAsync<OwnProductResponse>())!;
        Assert.Equal("Public", published.Visibility);
        var publicItems = (await client.GetFromJsonAsync<OwnProductPage>("/api/v1/seller/products?status=Public"))!;
        Assert.Equal(item.Product.Id, Assert.Single(publicItems.Items).Product.Id);
        var publicJson = await guest.GetStringAsync($"/api/v1/products/{item.Product.Id}");
        Assert.DoesNotContain("ownerId", publicJson);
        Assert.DoesNotContain("imageId", publicJson);
        Assert.DoesNotContain("version", publicJson, StringComparison.OrdinalIgnoreCase);
        var draft = await Create(client, Body("Cà phê bản nháp"));
        var storefrontVersion = (await storefront.Content.ReadFromJsonAsync<SellerProfileResponse>())!.Version;
        var hideStorefront = await client.PutAsJsonAsync(
            "/api/v1/seller/profile",
            new
            {
                update.DisplayName,
                update.Province,
                update.SellerType,
                update.DescriptionVi,
                update.Categories,
                isPublished = false,
                expectedVersion = storefrontVersion,
            }
        );
        Assert.Equal(HttpStatusCode.OK, hideStorefront.StatusCode);
        var storefrontHidden = (await client.GetFromJsonAsync<OwnProductPage>("/api/v1/seller/products?status=Hidden"))!;
        var storefrontHiddenItem = Assert.Single(storefrontHidden.Items);
        Assert.Equal("Published", storefrontHiddenItem.Status);
        Assert.Equal("Hidden", storefrontHiddenItem.Visibility);
        Assert.Empty((await client.GetFromJsonAsync<OwnProductPage>("/api/v1/seller/products?status=Public"))!.Items);

        var hiddenResponse = await Publish(client, published, false);
        Assert.Equal(HttpStatusCode.OK, hiddenResponse.StatusCode);
        var hidden = (await hiddenResponse.Content.ReadFromJsonAsync<OwnProductResponse>())!;
        Assert.Equal("Draft", hidden.Status);
        Assert.Equal("Hidden", hidden.Visibility);
        var hiddenItems = (await client.GetFromJsonAsync<OwnProductPage>("/api/v1/seller/products?status=Hidden"))!;
        Assert.Equal(item.Product.Id, Assert.Single(hiddenItems.Items).Product.Id);
        var unpublishedItems = (await client.GetFromJsonAsync<OwnProductPage>("/api/v1/seller/products?status=Unpublished"))!;
        Assert.Equal(draft.Product.Id, Assert.Single(unpublishedItems.Items).Product.Id);
        Assert.Equal(HttpStatusCode.NotFound, (await guest.GetAsync($"/api/v1/products/{item.Product.Id}")).StatusCode);
    }

    [Fact]
    public async Task OtherSellerCannotReadOrModifyPrivateCatalogMediaOrProduct()
    {
        var a = await Account();
        using var clientA = a.Client;
        await Profile(clientA);
        var item = await Create(clientA);
        var b = await Account();
        using var clientB = b.Client;
        await Profile(clientB);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (
                await clientB.PutAsJsonAsync($"/api/v1/seller/products/{item.Product.Id}", Body(version: item.Version))
            ).StatusCode
        );
        Assert.Equal(HttpStatusCode.NotFound, (await Publish(clientB, item)).StatusCode);
        Assert.Empty((await clientB.GetFromJsonAsync<OwnProductPage>("/api/v1/seller/products"))!.Items);
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(Photo), "file", "product.png");
        var upload = await clientA.PostAsync("/api/v1/seller/products/images", form);
        Assert.Equal(HttpStatusCode.OK, upload.StatusCode);
        var image = (await upload.Content.ReadFromJsonAsync<ProductImageResponse>())!;
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await clientB.GetAsync($"/api/v1/seller/products/images/{image.Id}")).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await clientB.PostAsJsonAsync("/api/v1/seller/products", Body(image: image.Id))).StatusCode
        );
    }

    [Fact]
    public async Task StaleUpdatesAndPublicationsCannotOverwriteProduct()
    {
        var account = await Account();
        using var client = account.Client;
        await Profile(client);
        var item = await Create(client);
        var response = await client.PutAsJsonAsync(
            $"/api/v1/seller/products/{item.Product.Id}",
            Body("Cà phê phiên bản mới", item.Version, category: "rice")
        );
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var updated = (await response.Content.ReadFromJsonAsync<OwnProductResponse>())!;
        Assert.Equal("rice", updated.Product.Category.Code);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (
                await client.PutAsJsonAsync($"/api/v1/seller/products/{item.Product.Id}", Body("Ghi đè", item.Version))
            ).StatusCode
        );
        Assert.Equal(HttpStatusCode.Conflict, (await Publish(client, item)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Publish(client, updated)).StatusCode);
    }

    [Fact]
    public async Task DraftWithoutUnitIsAllowed_ButPublicationRequiresCompleteInformation()
    {
        var account = await Account();
        using var client = account.Client;
        await Profile(client);
        var item = await Create(client, Body(unit: ""));
        Assert.Equal(HttpStatusCode.BadRequest, (await Publish(client, item)).StatusCode);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.PostAsJsonAsync("/api/v1/seller/products", Body(moq: 5, capacity: 2))).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.PostAsJsonAsync("/api/v1/seller/products", Body(moq: 1.1234m))).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.PostAsJsonAsync("/api/v1/seller/products", Body(category: "unknown"))).StatusCode
        );
    }

    [Fact]
    public async Task PublicFiltersSearchAndPagingUseProducts_AndSupplierVisibility()
    {
        var account = await Account();
        using var client = account.Client;
        var profile = await Profile(client);
        var first = await Create(client, Body("Cà phê Đắk Lắk A"));
        Assert.Equal(HttpStatusCode.OK, (await Publish(client, first)).StatusCode);
        var second = await Create(client, Body("Cà phê Đắk Lắk B"));
        await Publish(client, second);
        await Create(client, Body("Nháp riêng tư"));
        using var guest = factory.NewClient();
        var query =
            $"sellerId={profile.Profile.Id}&q=ca%20phe%20dak%20lak&category=coffee&market=EU&minimumLevel=0&sort=name-asc&pageSize=1";
        var page = (await guest.GetFromJsonAsync<ProductPage>($"/api/v1/products?{query}"))!;
        Assert.Equal(2, page.TotalCount);
        Assert.Equal(first.Product.Id, Assert.Single(page.Items).Id);
        Assert.Equal(
            second.Product.Id,
            Assert.Single((await guest.GetFromJsonAsync<ProductPage>($"/api/v1/products?{query}&page=2"))!.Items).Id
        );
        Assert.Empty(
            (
                await guest.GetFromJsonAsync<ProductPage>(
                    $"/api/v1/products?sellerId={profile.Profile.Id}&category=rice"
                )
            )!.Items
        );
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var seller = await db.SellerProfiles.SingleAsync(s => s.Id == profile.Profile.Id);
        seller.Status = SellerProfileStatus.Suspended;
        await db.SaveChangesAsync();
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await guest.GetAsync($"/api/v1/products/{first.Product.Id}")).StatusCode
        );
        Assert.Empty(
            (await guest.GetFromJsonAsync<ProductPage>($"/api/v1/products?sellerId={profile.Profile.Id}"))!.Items
        );
        Assert.Equal(
            HttpStatusCode.Conflict,
            (
                await client.PutAsJsonAsync($"/api/v1/seller/products/{first.Product.Id}", Body(version: first.Version))
            ).StatusCode
        );
    }

    [Theory]
    [InlineData("page=0")]
    [InlineData("pageSize=100")]
    [InlineData("minimumLevel=4")]
    [InlineData("sort=bad")]
    [InlineData("category=bad")]
    public async Task InvalidPublicQueryIsRejected(string query)
    {
        using var guest = factory.NewClient();
        Assert.Equal(HttpStatusCode.BadRequest, (await guest.GetAsync($"/api/v1/products?{query}")).StatusCode);
    }

    [Fact]
    public async Task PhotoIsDecodedAndServedOnlyThroughPublishedProduct()
    {
        var account = await Account();
        using var client = account.Client;
        var profile = await Profile(client);
        using var form = new MultipartFormDataContent();
        form.Add(new ByteArrayContent(Photo), "file", "photo.png");
        var upload = await client.PostAsync("/api/v1/seller/products/images", form);
        Assert.Equal(HttpStatusCode.OK, upload.StatusCode);
        var image = (await upload.Content.ReadFromJsonAsync<ProductImageResponse>())!;
        var item = await Create(client, Body(image: image.Id));
        using var guest = factory.NewClient();
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await guest.GetAsync($"/api/v1/products/{item.Product.Id}/image")).StatusCode
        );
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await guest.GetAsync($"/api/v1/seller/products/images/{image.Id}")).StatusCode
        );
        var published = (await (await Publish(client, item)).Content.ReadFromJsonAsync<OwnProductResponse>())!;
        var response = await guest.GetAsync($"/api/v1/products/{item.Product.Id}/image");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("image/jpeg", response.Content.Headers.ContentType!.MediaType);
        Assert.Equal("no-store,no-cache", response.Headers.CacheControl!.ToString().Replace(" ", ""));
        var bytes = await response.Content.ReadAsByteArrayAsync();
        Assert.Equal(255, bytes[0]);
        Assert.Equal(216, bytes[1]);
        Assert.NotEqual(Photo, bytes);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
        var seller = await db.SellerProfiles.SingleAsync(s => s.Id == profile.Profile.Id);
        seller.Status = SellerProfileStatus.Draft;
        await db.SaveChangesAsync();
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await guest.GetAsync($"/api/v1/products/{item.Product.Id}/image")).StatusCode
        );
        using var bad = new MultipartFormDataContent();
        bad.Add(new ByteArrayContent("%PDF-1.4\n%%EOF"u8.ToArray()), "file", "fake.jpg");
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await client.PostAsync("/api/v1/seller/products/images", bad)).StatusCode
        );
    }

    [Fact]
    public async Task ImportUsesOwnedCompletedOnboarding_WithoutDuplicatesOrOverwrites()
    {
        var account = await Account();
        using var client = account.Client;
        await Profile(client);
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.OnboardingRecords.Add(
                new OnboardingRecord
                {
                    OwnerId = account.Owner,
                    Role = "Seller",
                    Completed = true,
                    UpdatedAt = DateTimeOffset.UtcNow,
                    DraftJson = JsonSerializer.Serialize(
                        new
                        {
                            products = new[]
                            {
                                new
                                {
                                    id = "source-1",
                                    name = "Nông sản khác",
                                    category = "other",
                                    moq = "2",
                                    capacity = "10",
                                    description = "Sản phẩm khai báo trong hồ sơ ban đầu.",
                                    markets = new[] { "AU" },
                                },
                            },
                        }
                    ),
                }
            );
            await db.SaveChangesAsync();
        }
        var imported = await client.PostAsync("/api/v1/seller/products/import-onboarding", null);
        Assert.Equal(HttpStatusCode.OK, imported.StatusCode);
        Assert.Equal(1, (await imported.Content.ReadFromJsonAsync<ProductImportResponse>())!.CreatedCount);
        var item = Assert.Single((await client.GetFromJsonAsync<OwnProductPage>("/api/v1/seller/products"))!.Items);
        Assert.Equal("Draft", item.Status);
        Assert.True(item.Imported);
        Assert.Equal("", item.Product.Unit);
        Assert.Null(item.Product.ReferencePrice);
        Assert.Equal("AU", Assert.Single(item.Product.Markets).Code);
        var edit = await client.PutAsJsonAsync(
            $"/api/v1/seller/products/{item.Product.Id}",
            Body("Sản phẩm đã biên tập", item.Version)
        );
        Assert.Equal(HttpStatusCode.OK, edit.StatusCode);
        var again = (
            await (
                await client.PostAsync("/api/v1/seller/products/import-onboarding", null)
            ).Content.ReadFromJsonAsync<ProductImportResponse>()
        )!;
        Assert.Equal(0, again.CreatedCount);
        Assert.Equal(1, again.SkippedCount);
        var latest = Assert.Single((await client.GetFromJsonAsync<OwnProductPage>("/api/v1/seller/products"))!.Items);
        Assert.Equal("Sản phẩm đã biên tập", latest.Product.NameVi);
        var other = await Account();
        using var otherClient = other.Client;
        await Profile(otherClient);
        Assert.Equal(
            HttpStatusCode.Conflict,
            (await otherClient.PostAsync("/api/v1/seller/products/import-onboarding", null)).StatusCode
        );
    }

    [Fact]
    public async Task ImportedPhotoGetsSeparateCatalogMedia_WhileOriginalStaysPrivate()
    {
        var account = await Account();
        using var client = account.Client;
        await Profile(client);
        using var form = new MultipartFormDataContent();
        var photo = new ByteArrayContent(Photo);
        photo.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(photo, "file", "onboarding.png");
        var upload = await client.PostAsync("/api/v1/onboarding/files", form);
        Assert.Equal(HttpStatusCode.OK, upload.StatusCode);
        var attachment = (await upload.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetString()!;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<VygoDbContext>();
            db.OnboardingRecords.Add(
                new OnboardingRecord
                {
                    OwnerId = account.Owner,
                    Role = "Seller",
                    Completed = true,
                    UpdatedAt = DateTimeOffset.UtcNow,
                    DraftJson = JsonSerializer.Serialize(
                        new
                        {
                            products = new[]
                            {
                                new
                                {
                                    id = "photo-source",
                                    name = "Gạo thử nghiệm ảnh",
                                    category = "rice",
                                    moq = "5",
                                    capacity = "100",
                                    image = new { id = attachment },
                                },
                            },
                        }
                    ),
                }
            );
            await db.SaveChangesAsync();
        }
        var imported = (
            await (
                await client.PostAsync("/api/v1/seller/products/import-onboarding", null)
            ).Content.ReadFromJsonAsync<ProductImportResponse>()
        )!;
        Assert.Equal(1, imported.CreatedCount);
        Assert.Equal(0, imported.ImagesSkipped);
        var item = Assert.Single((await client.GetFromJsonAsync<OwnProductPage>("/api/v1/seller/products"))!.Items);
        Assert.NotNull(item.ImageId);
        Assert.NotEqual(Guid.Parse(attachment.Split('/').Last()), item.ImageId);
        var updated = (
            await (
                await client.PutAsJsonAsync(
                    $"/api/v1/seller/products/{item.Product.Id}",
                    Body(version: item.Version, image: item.ImageId)
                )
            ).Content.ReadFromJsonAsync<OwnProductResponse>()
        )!;
        Assert.Equal(HttpStatusCode.OK, (await Publish(client, updated)).StatusCode);
        using var guest = factory.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await guest.GetAsync($"/api/v1/products/{item.Product.Id}/image")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Unauthorized,
            (await guest.GetAsync($"/api/v1/onboarding/files/{attachment.Split('/').Last()}")).StatusCode
        );
    }
}
