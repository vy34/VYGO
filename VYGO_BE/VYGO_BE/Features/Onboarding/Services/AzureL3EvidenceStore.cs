using Azure;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Onboarding.Contracts;

namespace VYGO.Api.Features.Onboarding.Services;

// Official SDK handles authorization/retries. SAS stays on the server and is
// never returned as a download URL. No container is created or made public here.
public sealed class AzureL3EvidenceStore : IL3EvidenceStore
{
    private readonly BlobContainerClient container;
    public bool ProductionReady => true;

    public AzureL3EvidenceStore(IConfiguration config)
    {
        if (
            !Uri.TryCreate(config["L3:Azure:ContainerUrl"], UriKind.Absolute, out var uri)
            || uri.Scheme != "https"
            || !uri.IsDefaultPort
            || uri.UserInfo != ""
            || uri.Query != ""
            || uri.Fragment != ""
            || !uri.Host.EndsWith(".blob.core.windows.net", StringComparison.OrdinalIgnoreCase)
            || uri.AbsolutePath.Trim('/').Split('/').Length != 1
            || uri.AbsolutePath.Trim('/').Length == 0
            || string.IsNullOrWhiteSpace(config["L3:Azure:SasToken"])
        )
            throw new InvalidOperationException(
                "Configure a private HTTPS Azure container URL and L3:Azure:SasToken through secrets."
            );
        var options = new BlobClientOptions();
        options.Diagnostics.IsLoggingEnabled = false;
        options.Diagnostics.IsLoggingContentEnabled = false;
        options.Retry.MaxRetries = 2;
        options.Retry.NetworkTimeout = TimeSpan.FromSeconds(20);
        container = new BlobContainerClient(
            uri,
            new AzureSasCredential(config["L3:Azure:SasToken"]!.TrimStart('?')),
            options
        );
    }

    private async Task PrivateContainer(CancellationToken ct)
    {
        var properties = await container.GetPropertiesAsync(cancellationToken: ct);
        if (properties.Value.PublicAccess != PublicAccessType.None)
            throw new OnboardingException("L3_STORAGE_NOT_PRIVATE", 409);
    }

    public async Task PutAsync(Guid id, byte[] bytes, CancellationToken ct)
    {
        try
        {
            await PrivateContainer(ct);
            await container
                .GetBlobClient(id.ToString("N"))
                .UploadAsync(
                    new BinaryData(bytes),
                    new BlobUploadOptions
                    {
                        Conditions = new BlobRequestConditions { IfNoneMatch = ETag.All },
                        HttpHeaders = new BlobHttpHeaders
                        {
                            ContentType = "application/octet-stream",
                            CacheControl = "no-store",
                        },
                    },
                    ct
                );
        }
        catch (RequestFailedException)
        {
            throw new OnboardingException("L3_STORAGE_UNAVAILABLE", 503);
        }
    }

    public async Task<byte[]> ReadAsync(Guid id, CancellationToken ct)
    {
        try
        {
            await PrivateContainer(ct);
            var blob = container.GetBlobClient(id.ToString("N"));
            var properties = await blob.GetPropertiesAsync(cancellationToken: ct);
            if (!properties.Value.IsServerEncrypted || properties.Value.ContentLength > 15 * 1024 * 1024)
                throw new OnboardingException("L3_STORAGE_INVALID", 409);
            var download = await blob.DownloadContentAsync(ct);
            var bytes = download.Value.Content.ToArray();
            if (bytes.Length > 15 * 1024 * 1024)
                throw new OnboardingException("L3_STORAGE_INVALID", 409);
            return bytes;
        }
        catch (RequestFailedException)
        {
            throw new OnboardingException("L3_STORAGE_UNAVAILABLE", 503);
        }
    }
}
