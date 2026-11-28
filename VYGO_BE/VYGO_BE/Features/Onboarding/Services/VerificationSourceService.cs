using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Onboarding.Contracts;
using VYGO.Api.Features.Onboarding.Models;
using VYGO.Api.Shared.Persistence;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed class VerificationSourceService(VygoDbContext db, IConfiguration configuration, TimeProvider clock)
    : IVerificationSourceService
{
    private string[] ConfiguredHosts =>
        configuration.GetSection("Documents:Certificates:IssuerHosts").Get<string[]>() ?? [];

    public async Task<IReadOnlyList<VerificationSourceResponse>> ListAsync(CancellationToken ct)
    {
        var sources = CertificateVerificationPolicy
            .BuiltInSources()
            .ToDictionary(source => source.Host, StringComparer.OrdinalIgnoreCase);
        foreach (var host in ConfiguredHosts)
            if (ValidHost(host))
                sources.TryAdd(host.ToLowerInvariant(), new(host.ToLowerInvariant(), host, true, null));
        foreach (var source in await db.VerificationSources.AsNoTracking().ToListAsync(ct))
            sources[source.Host] = Map(source);
        return sources.Values.OrderBy(source => source.Name).ThenBy(source => source.Host).ToArray();
    }

    public async Task<VerificationSourceResponse> SaveAsync(
        Guid admin,
        string host,
        SaveVerificationSourceRequest request,
        CancellationToken ct
    )
    {
        host = host.Trim().ToLowerInvariant();
        if (!ValidHost(host) || request.Name.Trim().Length < 2)
            throw new OnboardingException("VERIFICATION_SOURCE_INVALID");
        var source = await db.VerificationSources.SingleOrDefaultAsync(source => source.Host == host, ct);
        if (source is null)
        {
            if (request.ExpectedVersion is not null)
                throw new OnboardingException("VERIFICATION_SOURCE_CHANGED", 409);
            source = new VerificationSource { Host = host };
            db.VerificationSources.Add(source);
        }
        else if (Convert.ToBase64String(source.RowVersion) != request.ExpectedVersion)
            throw new OnboardingException("VERIFICATION_SOURCE_CHANGED", 409);
        source.Name = request.Name.Trim();
        source.Enabled = request.Enabled;
        source.UpdatedBy = admin;
        source.UpdatedAt = clock.GetUtcNow();
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new OnboardingException("VERIFICATION_SOURCE_CHANGED", 409);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            throw new OnboardingException("VERIFICATION_SOURCE_CHANGED", 409);
        }
        return Map(source);
    }

    public async Task<bool> AllowedAsync(string certificateName, string url, CancellationToken ct)
    {
        if (!CertificateVerificationPolicy.ValidSourceUrl(url))
            return false;
        var host = new Uri(url).DnsSafeHost.ToLowerInvariant();
        var source = await db
            .VerificationSources.AsNoTracking()
            .SingleOrDefaultAsync(source => source.Host == host, ct);
        if (source is null)
            return CertificateVerificationPolicy.AllowedSource(certificateName, url, ConfiguredHosts);
        return source.Enabled
            && (
                !CertificateVerificationPolicy.BuiltInSources().Any(builtIn => builtIn.Host == host)
                || CertificateVerificationPolicy.AllowedSource(certificateName, url, ConfiguredHosts)
            );
    }

    private static bool ValidHost(string host) =>
        host.Length <= 253
        && !host.EndsWith('.')
        && host.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-')
        && host.Split('.')
            .All(label =>
                label.Length is > 0 and <= 63
                && char.IsAsciiLetterOrDigit(label[0])
                && char.IsAsciiLetterOrDigit(label[^1])
            )
        && CertificateVerificationPolicy.ValidSourceUrl("https://" + host + "/");

    private static VerificationSourceResponse Map(VerificationSource source) =>
        new(source.Host, source.Name, source.Enabled, Convert.ToBase64String(source.RowVersion));
}
