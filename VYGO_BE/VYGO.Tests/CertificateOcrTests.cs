using VYGO.Infrastructure.Onboarding;
using Xunit;

namespace VYGO.Tests;

public sealed class CertificateOcrTests
{
    [Fact]
    public void ExtractsLabelledFields_AndDoesNotInventMissingOrAmbiguousValues()
    {
        var fields = CertificateVerificationService.Extract("Certificate No.: ISO-001\nIssued by: Certification Body\nCompany Name: Seller A\nScope: Packing rice\nValid until: 2027-11-10\nAddress: Hanoi\nAddress: HCM City");
        Assert.Equal("ISO-001", fields["number"]); Assert.Equal("Seller A", fields["companyName"]);
        Assert.Equal("Certification Body", fields["issuer"]); Assert.Equal("2027-11-10", fields["expiry"]);
        Assert.False(fields.ContainsKey("address"));
        Assert.Empty(CertificateVerificationService.Extract("A certificate image without labelled fields"));
        Assert.Equal("VN-002", CertificateVerificationService.Extract("Số chứng nhận: VN-002")["number"]);
    }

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
        Assert.True(CertificateVerificationPolicy.AllowedSource("VietGAP", "https://issuer.example/record", ["issuer.example"]));
        Assert.True(CertificateVerificationPolicy.Source("FDA Food Facility").RegistrationOnly);
        Assert.Contains("tracesnt", CertificateVerificationPolicy.Source("EU Organic").LookupUrl);
    }
}
