using VYGO.Api.Features.Onboarding.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class CertificateOcrTests
{
    [Theory]
    [InlineData("Ngày cấp: Ngày hết hạn:\n\n15/10/2026 14/10/2028", "2028-10-14")]
    [InlineData("Ngày hết hạn: Ngày cấp:\n14/10/2028 15/10/2026", "2028-10-14")]
    [InlineData("Ngày cấp: 15/10/2026 Ngày hết hạn: 14/10/2028", "2028-10-14")]
    [InlineData("Ngày hết hạn:\n\n14/10/2028", "2028-10-14")]
    [InlineData("Hiệu lực đến: 14/10/2028", "2028-10-14")]
    [InlineData("Expiry date: 2028-10-14", "2028-10-14")]
    [InlineData("Valid until: 14-10-2028", "2028-10-14")]
    [InlineData("Expiration date: 14.10.2028", "2028-10-14")]
    [InlineData("Ngày hết hạn: 03/04/2028", "2028-04-03")]
    [InlineData("Ngày hết hạn: 29/02/2028", "2028-02-29")]
    [InlineData("Ngày hết hạn: 14/10/2028\nValid until: 2028-10-14", "2028-10-14")]
    public void ExtractsExpiryFromLabelledDatesAndPairedColumns(string text, string expected) =>
        Assert.Equal(expected, CertificateVerificationService.Extract(text)["expiry"]);

    [Theory]
    [InlineData("Ngày cấp: 15/10/2026")]
    [InlineData("15/10/2026 14/10/2028")]
    [InlineData("Ngày cấp: Ngày hết hạn:\n15/10/2026")]
    [InlineData("Ngày hết hạn: 31/02/2028")]
    [InlineData("Ngày hết hạn: 29/02/2027")]
    [InlineData("Ngày hết hạn: 14/10/2028\nValid until: 2029-10-14")]
    [InlineData("Ngày hết hạn:\n\f14/10/2028")]
    [InlineData("Ngày hết hạn:\nNgày lập: 15/10/2026")]
    [InlineData("Ngày hết hạn:\nLâm Đồng, ngày 15/10/2026")]
    [InlineData("Expiry date: Issue date: 15/10/2026")]
    public void DoesNotUseIssueInvalidAmbiguousOrUnlabelledDatesAsExpiry(string text) =>
        Assert.False(CertificateVerificationService.Extract(text).ContainsKey("expiry"));

    [Theory]
    [InlineData("Tén doanh nghiép:\n\nCONG TY CP TAP DOAN LOC TROI")]
    [InlineData("Tên doanh nghiệp\nCÔNG TY CP TẬP ĐOÀN LỘC TRỜI")]
    [InlineData("Tên công ty： CÔNG TY CP TẬP ĐOÀN LỘC TRỜI")]
    [InlineData("Doanh nghiệp / Cơ sở:\nCÔNG TY CP TẬP ĐOÀN LỘC TRỜI")]
    [InlineData("Company Name:\nLOC TROI GROUP JOINT-STOCK COMPANY")]
    public void ExtractsCompanyFromLabelledInlineOrFollowingLine(string text)
    {
        var fields = CertificateVerificationService.Extract(text + "\nĐịa chỉ: An Giang");
        Assert.True(fields.ContainsKey("companyName"));
        Assert.Contains("TROI", BusinessDocumentVerifier.Normalize(fields["companyName"]).ToUpperInvariant());
        Assert.Equal("An Giang", fields["address"]);
    }

    [Theory]
    [InlineData("Tên doanh nghiệp:\n\nĐịa chỉ: An Giang")]
    [InlineData("Tên doanh nghiệp:\nPhạm vi\nTrồng lúa")]
    [InlineData("Tên doanh nghiệp:\n\fCÔNG TY TRANG KHÁC")]
    [InlineData("Tên doanh nghiệp:\n02 / THÔNG TIN CHỨNG NHẬN")]
    [InlineData("Tên doanh nghiệp:\nCông ty A\nCompany Name:\nCompany B")]
    [InlineData("Đơn vị cấp: Certification Body\nCÔNG TY KHÔNG CÓ NHÃN")]
    public void DoesNotGuessCompanyFromAnotherFieldPageOrConflictingNames(string text) =>
        Assert.False(CertificateVerificationService.Extract(text).ContainsKey("companyName"));

    [Fact]
    public void ExtractsLabelledFields_AndDoesNotInventMissingOrAmbiguousValues()
    {
        var fields = CertificateVerificationService.Extract(
            "Certificate No.: ISO-001\nIssued by: Certification Body\nCompany Name: Seller A\nScope: Packing rice\nValid until: 2027-11-10\nAddress: Hanoi\nAddress: HCM City"
        );
        Assert.Equal("ISO-001", fields["number"]);
        Assert.Equal("Seller A", fields["companyName"]);
        Assert.Equal("Certification Body", fields["issuer"]);
        Assert.Equal("2027-11-10", fields["expiry"]);
        Assert.False(fields.ContainsKey("address"));
        Assert.Empty(CertificateVerificationService.Extract("A certificate image without labelled fields"));
        Assert.Equal("VN-002", CertificateVerificationService.Extract("Số chứng nhận: VN-002")["number"]);
    }

    [Fact]
    public void ExtractsCertificateSubmissionFieldsAcrossLabelledRows()
    {
        var fields = CertificateVerificationService.Extract(
            "Tên chứng nhận: USDA Organic\nSố chứng nhận\nUSDA-001\nTổ chức cấp:\nGreen Certification Ltd\nPhạm vi sản phẩm / thị trường: Organic rice\nNgày hết hạn: Không có"
        );
        Assert.Equal("USDA Organic", fields["name"]);
        Assert.Equal("USDA-001", fields["number"]);
        Assert.Equal("Green Certification Ltd", fields["issuer"]);
        Assert.Equal("Organic rice", fields["scope"]);
        Assert.Equal("true", fields["noExpiry"]);
    }

    [Theory]
    [InlineData("Certificate name: USDA Organic")]
    [InlineData("Expiry date: None\nExpiry date: 31/02/2028")]
    [InlineData("Certificate has no expiry date\nIssue date: 15/10/2026 Expiry date: 15/10/2028")]
    public void MissingOrConflictingExpiryDoesNotDeclareNoExpiry(string text) =>
        Assert.False(CertificateVerificationService.Extract(text).ContainsKey("noExpiry"));

    [Theory]
    [InlineData("https://www.iafcertsearch.org/certification/123", true)]
    [InlineData("https://www.iafcertsearch.org.attacker.example/123", false)]
    [InlineData("https://www.iafcertsearch.org@attacker.example/123", false)]
    [InlineData("http://www.iafcertsearch.org/123", false)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData("https://127.0.0.1/", false)]
    public void SourceReferencesMustMatchTrustedHttpsHosts(string source, bool allowed) =>
        Assert.Equal(allowed, CertificateVerificationPolicy.AllowedSource("ISO 22000", source, []));

    [Fact]
    public void IssuerSourcesRequireExplicitConfiguration_AndFdaIsRegistrationOnly()
    {
        Assert.False(CertificateVerificationPolicy.AllowedSource("VietGAP", "https://issuer.example/record", []));
        Assert.True(
            CertificateVerificationPolicy.AllowedSource("VietGAP", "https://issuer.example/record", ["issuer.example"])
        );
        Assert.True(CertificateVerificationPolicy.Source("FDA Food Facility").RegistrationOnly);
        Assert.Contains("tracesnt", CertificateVerificationPolicy.Source("EU Organic").LookupUrl);
    }
}
