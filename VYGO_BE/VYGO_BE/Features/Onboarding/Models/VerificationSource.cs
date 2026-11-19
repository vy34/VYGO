namespace VYGO.Api.Features.Onboarding.Models;

public sealed class VerificationSource
{
    public string Host { get; set; } = "";
    public string Name { get; set; } = "";
    public bool Enabled { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
    public Guid UpdatedBy { get; set; }
    public byte[] RowVersion { get; set; } = [];
}
