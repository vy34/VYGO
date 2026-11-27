using System.ComponentModel.DataAnnotations;

namespace VYGO.Api.Features.Onboarding.Contracts;

public sealed record VerificationSourceResponse(string Host, string Name, bool Enabled, string? Version);

public sealed class SaveVerificationSourceRequest
{
    [Required, StringLength(200)]
    public string Name { get; init; } = "";
    public bool Enabled { get; init; } = true;

    [StringLength(100)]
    public string? ExpectedVersion { get; init; }
}

public interface IVerificationSourceService
{
    Task<IReadOnlyList<VerificationSourceResponse>> ListAsync(CancellationToken ct);
    Task<VerificationSourceResponse> SaveAsync(
        Guid admin,
        string host,
        SaveVerificationSourceRequest request,
        CancellationToken ct
    );
    Task<bool> AllowedAsync(string certificateName, string url, CancellationToken ct);
}
