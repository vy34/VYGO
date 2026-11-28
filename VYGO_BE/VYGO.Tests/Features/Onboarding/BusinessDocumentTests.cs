using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using VYGO.Api.Features.Auth.Models;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Services;
using VYGO.Api.Shared.Persistence;
using Xunit;

namespace VYGO.Tests;

[Collection("Authentication")]
public sealed class BusinessDocumentTests(AuthApiFactory factory)
{
    private sealed class OcrStub(string status, string text) : IDocumentOcr
    {
        public int Calls { get; private set; }

        public Task<DocumentOcrResult> ReadAsync(string path, CancellationToken ct)
        {
            Calls++;
            return Task.FromResult(new DocumentOcrResult(status, text));
        }
    }

    private sealed class RegistryStub(string status = "Found", BusinessRegistryEntry? entry = null)
        : IBusinessRegistryLookup
    {
        public int Calls { get; private set; }
        public string? TaxId { get; private set; }

        public Task<BusinessRegistryResult> FindAsync(string taxId, CancellationToken ct, string? companyName = null)
        {
            Calls++;
            TaxId = taxId;
            return Task.FromResult(
                new BusinessRegistryResult(
                    status,
                    status == "Found"
                        ? entry
                            ?? new(
                                "0104429146",
                                "CÔNG TY TNHH VIETTEL OVERSEAS",
                                "Tầng 39, Hà Nội, Việt Nam",
                                "https://dichvuthongtin.dkkd.gov.vn/inf/default.aspx?search=" + taxId
                            )
                        : null
                )
            );
        }
    }

    private sealed class WaitingOcr : IDocumentOcr
    {
        public TaskCompletionSource Entered { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public TaskCompletionSource<DocumentOcrResult> Result { get; } =
            new(TaskCreationOptions.RunContinuationsAsynchronously);

        public async Task<DocumentOcrResult> ReadAsync(string path, CancellationToken ct)
        {
            Entered.TrySetResult();
            return await Result.Task.WaitAsync(ct);
        }
    }

    private sealed class WaitingRegistry : IBusinessRegistryLookup
    {
        public TaskCompletionSource Entered { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public TaskCompletionSource<BusinessRegistryResult> Result { get; } =
            new(TaskCreationOptions.RunContinuationsAsynchronously);

        public async Task<BusinessRegistryResult> FindAsync(
            string taxId,
            CancellationToken ct,
            string? companyName = null
        )
        {
            Entered.TrySetResult();
            return await Result.Task.WaitAsync(ct);
        }
    }

    private async Task<(Guid Owner, Guid File)> Upload(IServiceProvider services)
    {
        var db = services.GetRequiredService<VygoDbContext>();
        var owner = Guid.NewGuid();
        db.Users.Add(
            new ApplicationUser
            {
                Id = owner,
                DisplayName = "OCR test",
                CreatedAt = DateTimeOffset.UtcNow,
            }
        );
        await db.SaveChangesAsync();
        var service = services.GetRequiredService<IOnboardingService>();
        var file = await service.UploadAsync(
            owner,
            "ocr-test.pdf",
            "application/pdf",
            Encoding.ASCII.GetBytes("%PDF-1.4\n% test\n%%EOF"),
            default
        );
        return (owner, Guid.Parse(file.Id.Split('/').Last()));
    }

    private BusinessDocumentVerifier Verifier(
        IServiceProvider services,
        IDocumentOcr ocr,
        IBusinessRegistryLookup registry
    ) =>
        new(
            services.GetRequiredService<VygoDbContext>(),
            services.GetRequiredService<IConfiguration>(),
            ocr,
            registry,
            TimeProvider.System
        );

    [Theory]
    [InlineData(
        "Tên doanh nghiệp: CÔNG TY TNHH VIETTEL OVERSEAS\nĐịa chỉ trụ sở chính: Tầng 39, Hà Nội, Việt Nam",
        "Matched",
        100
    )]
    [InlineData("Tên doanh nghiệp: Công ty khác\nĐịa chỉ trụ sở chính: Tầng 39, Hà Nội, Việt Nam", "Mismatch", 66)]
    [InlineData("Tên doanh nghiệp: CÔNG TY TNHH VIETTEL OVERSEAS\nĐịa chỉ trụ sở chính: Địa chỉ khác", "Mismatch", 66)]
    [InlineData("", "PartialMatch", 33)]
    public async Task AllThreeFieldsAreRequiredForFullMatch_AndReportIsCached(string fields, string status, int percent)
    {
        using var scope = factory.Services.CreateScope();
        var (owner, file) = await Upload(scope.ServiceProvider);
        var ocr = new OcrStub("Read", "Mã số doanh nghiệp: 0104429146\n" + fields);
        var registry = new RegistryStub();
        var verifier = Verifier(scope.ServiceProvider, ocr, registry);
        var result = await verifier.CheckAsync(owner, file, default);
        Assert.Equal(status, result.Status);
        Assert.Equal(percent, result.MatchPercent);
        Assert.Equal("0104429146", registry.TaxId);
        Assert.Equal(3, result.Fields.Count);
        var cached = await verifier.CheckAsync(owner, file, default);
        Assert.Equal(result.Status, cached.Status);
        Assert.Equal(result.CheckedAt, cached.CheckedAt);
        Assert.Equal(1, ocr.Calls);
        Assert.Equal(1, registry.Calls);
    }

    [Theory]
    [InlineData("No numbers", "NoTaxId")]
    [InlineData("MST: 0104429146\nMST: 0314892345", "AmbiguousTaxId")]
    public async Task MissingOrAmbiguousTaxIdDoesNotLookUpAnotherBusiness(string text, string expected)
    {
        using var scope = factory.Services.CreateScope();
        var (owner, file) = await Upload(scope.ServiceProvider);
        var registry = new RegistryStub();
        var result = await Verifier(scope.ServiceProvider, new OcrStub("Read", text), registry)
            .CheckAsync(owner, file, default);
        Assert.Equal(expected, result.Status);
        Assert.Equal(0, registry.Calls);
        Assert.Null(result.MatchPercent);
    }

    [Theory]
    [InlineData("LookupUnavailable")]
    [InlineData("NotFound")]
    public async Task RegistryFailureNeverProducesVerifiedBadge(string status)
    {
        using var scope = factory.Services.CreateScope();
        var (owner, file) = await Upload(scope.ServiceProvider);
        var result = await Verifier(
                scope.ServiceProvider,
                new OcrStub("Read", "MST: 0104429146"),
                new RegistryStub(status)
            )
            .CheckAsync(owner, file, default);
        Assert.Equal(status, result.Status);
        Assert.Null(result.MatchPercent);
        Assert.Empty(result.Fields);
    }

    [Fact]
    public async Task AnotherOwnerCannotReadOrGenerateCachedReport()
    {
        using var scope = factory.Services.CreateScope();
        var (owner, file) = await Upload(scope.ServiceProvider);
        var ocr = new OcrStub("OcrUnavailable", "");
        var verifier = Verifier(scope.ServiceProvider, ocr, new RegistryStub());
        Assert.Equal("OcrUnavailable", (await verifier.CheckAsync(owner, file, default)).Status);
        var error = await Assert.ThrowsAsync<OnboardingException>(() =>
            verifier.CheckAsync(Guid.NewGuid(), file, default)
        );
        Assert.Equal(404, error.Status);
        Assert.Equal(1, ocr.Calls);
        var progressError = await Assert.ThrowsAsync<OnboardingException>(() =>
            verifier.ProgressAsync(Guid.NewGuid(), file, default)
        );
        Assert.Equal(404, progressError.Status);
    }

    [Fact]
    public async Task ProgressFollowsActualOcrAndLookupWork()
    {
        using var scope = factory.Services.CreateScope();
        var (owner, file) = await Upload(scope.ServiceProvider);
        var ocr = new WaitingOcr();
        var registry = new WaitingRegistry();
        var verifier = Verifier(scope.ServiceProvider, ocr, registry);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var check = verifier.CheckAsync(owner, file, timeout.Token);
        await ocr.Entered.Task.WaitAsync(timeout.Token);
        Assert.Equal("Ocr", (await verifier.ProgressAsync(owner, file, timeout.Token)).Stage);
        ocr.Result.SetResult(new("Read", "MST: 0104429146"));
        await registry.Entered.Task.WaitAsync(timeout.Token);
        Assert.Equal("Lookup", (await verifier.ProgressAsync(owner, file, timeout.Token)).Stage);
        registry.Result.SetResult(new("NotFound"));
        Assert.Equal("NotFound", (await check).Status);
        Assert.Equal("Completed", (await verifier.ProgressAsync(owner, file, timeout.Token)).Stage);
    }

    [Fact]
    public async Task RegistryLookupRemainsIndependentOfFormTaxId()
    {
        using var scope = factory.Services.CreateScope();
        var (owner, file) = await Upload(scope.ServiceProvider);
        var registry = new RegistryStub();
        var result = await Verifier(
                scope.ServiceProvider,
                new OcrStub("Read", "Mã số doanh nghiệp: 0104429146-001"),
                registry
            )
            .CheckAsync(owner, file, default);
        Assert.Equal("0104429146001", registry.TaxId);
        Assert.NotEqual("Matched", result.Status);
    }

    private const string LocTroiName = "CÔNG TY CP TẬP ĐOÀN LỘC TRỜI";
    private const string LocTroiAddress = "Số 23 Hà Hoàng Hổ, Phường Long Xuyên, Tỉnh An Giang, Việt Nam";

    [Fact]
    public async Task DeclaredIdentityIsComparedSeparately_AndNeverCachedWithDocumentReport()
    {
        using var scope = factory.Services.CreateScope();
        var (owner, file) = await Upload(scope.ServiceProvider);
        var ocr = new OcrStub(
            "Read",
            "MST: 0104429146\nTên doanh nghiệp: CÔNG TY TNHH VIETTEL OVERSEAS\nĐịa chỉ: Tầng 39, Hà Nội, Việt Nam"
        );
        var verifier = Verifier(scope.ServiceProvider, ocr, new RegistryStub());
        var different = await verifier.CheckAsync(
            owner,
            file,
            default,
            new("0312345678", "Another Company", "Another address")
        );
        Assert.Equal("Matched", different.Status);
        Assert.Equal(100, different.MatchPercent);
        Assert.Equal("Mismatch", different.Identity!.Status);
        Assert.All(different.Identity.Fields, f => Assert.False(f.Matches));
        var corrected = await verifier.CheckAsync(
            owner,
            file,
            default,
            new("0104429146", "CONG TY TNHH VIETTEL OVERSEAS", "Tang 39, Ha Noi, Viet Nam")
        );
        Assert.Equal("Matched", corrected.Identity!.Status);
        Assert.Equal(1, ocr.Calls);
        var missing = await verifier.CheckAsync(owner, file, default, new("", "", ""));
        Assert.Equal("Incomplete", missing.Identity!.Status);
        Assert.Null((await verifier.CheckAsync(owner, file, default)).Identity);
    }

    [Fact]
    public async Task CertificateOverridesBilingualCoverLetter_AndReadsColonlessSection()
    {
        using var scope = factory.Services.CreateScope();
        var (owner, file) = await Upload(scope.ServiceProvider);
        var text =
            "THÔNG BÁO THAY ĐỔI GIẤY CHỨNG NHẬN ĐĂNG KÝ DOANH NGHIỆP\n"
            + "MST: 1600192619\nTên tổ chức/Name of organization: Tên cũ\n"
            + "Địa chỉ/Address: 23 Hà Hoàng Hổ, phường Long Xuyên, tỉnh An Giang, Việt Nam/ 23 Ha Hoang Ho Street, LongXuyen Ward, An Giang Province, Vietnam\n\f\n"
            + "GIẤY CHỨNG NHẬN ĐĂNG KÝ DOANH NGHIỆP\nMã số doanh nghiệp: 1600192619\n"
            + "1. Tên công ty\nTên công ty viết bằng tiếng Việt: CÔNG TY CP TẬP ĐOÀN\nLỘC TRỜI\n"
            + "Tên công ty viết bằng tiếng nước ngoài: LOC TROI GROUP JOINT-STOCK COMPANY\n"
            + "2. Địa chỉ trụ sở chính\nSố 23 Hà Hoang Ho, Phường Long Xuyên, Tinh An Giang, Việt Nam\n"
            + "Điện thoại: 0296.3841299\n3. Vốn điều lệ: 1.007.414.650.000 đồng";
        var registry = new RegistryStub(
            entry: new("1600192619", LocTroiName, LocTroiAddress, "https://dichvuthongtin.dkkd.gov.vn/inf/default.aspx")
        );
        var result = await Verifier(scope.ServiceProvider, new OcrStub("Read", text), registry)
            .CheckAsync(owner, file, default);
        Assert.Equal("Matched", result.Status);
        Assert.Equal(100, result.MatchPercent);
        Assert.Equal(LocTroiName, result.Fields.Single(x => x.Field == "companyName").DocumentValue);
    }

    [Theory]
    [InlineData(
        "23 Hà Hoàng Hổ, Phường Long Xuyên, Tỉnh An Giang, Việt Nam/ 23 Ha Hoang Ho Street, Long Xuyen Ward, An Giang Province, Vietnam",
        true
    )]
    [InlineData(
        "24 Hà Hoàng Hổ, Phường Long Xuyên, Tỉnh An Giang, Việt Nam/ 24 Ha Hoang Ho Street, Long Xuyen Ward, An Giang Province, Vietnam",
        false
    )]
    [InlineData("23/5 Hà Hoàng Hổ, Phường Long Xuyên, Tỉnh An Giang, Việt Nam", false)]
    public async Task AddressFormattingDoesNotHideDifferentHouseNumbers(string address, bool matches)
    {
        using var scope = factory.Services.CreateScope();
        var (owner, file) = await Upload(scope.ServiceProvider);
        var registry = new RegistryStub(
            entry: new("1600192619", LocTroiName, LocTroiAddress, "https://dichvuthongtin.dkkd.gov.vn/inf/default.aspx")
        );
        var text =
            $"MST: 1600192619\nTên tổ chức/Name of organization: {LocTroiName}\nĐịa chỉ/Address: {address}\nĐiện thoại: 0296.3841299";
        var result = await Verifier(scope.ServiceProvider, new OcrStub("Read", text), registry)
            .CheckAsync(owner, file, default);
        Assert.Equal(matches, result.Fields.Single(x => x.Field == "address").Matches);
        Assert.Equal(matches ? "Matched" : "Mismatch", result.Status);
    }
}
