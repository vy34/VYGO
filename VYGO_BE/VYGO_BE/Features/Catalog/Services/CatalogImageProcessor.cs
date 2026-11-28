using System.Diagnostics;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Catalog.Contracts;

namespace VYGO.Api.Features.Catalog.Services;

public sealed class CatalogImageProcessor(IConfiguration configuration) : ICatalogImageProcessor
{
    private static readonly SemaphoreSlim Workers = new(2, 2);

    public async Task<byte[]> ProcessAsync(byte[] bytes, CancellationToken ct)
    {
        if (bytes.Length is <= 0 or > 5 * 1024 * 1024)
            throw new CatalogException("PRODUCT_IMAGE_INVALID");
        var directory = new DirectoryInfo(Directory.GetCurrentDirectory());
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "scripts", "catalog-image.py")))
            directory = directory.Parent;
        var script =
            configuration["Documents:Catalog:ImageScriptPath"]
            ?? (directory is null ? "" : Path.Combine(directory.FullName, "scripts", "catalog-image.py"));
        if (!File.Exists(script))
            throw new CatalogException("IMAGE_PROCESSOR_UNAVAILABLE", 503);
        await Workers.WaitAsync(ct);
        var source = Path.Combine(Path.GetTempPath(), $"vygo-photo-{Guid.NewGuid():N}");
        var output = source + ".jpg";
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(20));
        using var process = new Process
        {
            StartInfo = new ProcessStartInfo(configuration["Documents:Ocr:PythonPath"] ?? "python")
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardError = true,
                RedirectStandardOutput = true,
            },
        };
        process.StartInfo.ArgumentList.Add(script);
        process.StartInfo.ArgumentList.Add(source);
        process.StartInfo.ArgumentList.Add(output);
        try
        {
            await File.WriteAllBytesAsync(source, bytes, ct);
            process.Start();
            var stdout = process.StandardOutput.ReadToEndAsync(timeout.Token);
            var stderr = process.StandardError.ReadToEndAsync(timeout.Token);
            await process.WaitForExitAsync(timeout.Token);
            await Task.WhenAll(stdout, stderr);
            if (process.ExitCode == 2)
                throw new CatalogException("IMAGE_PROCESSOR_UNAVAILABLE", 503);
            if (process.ExitCode != 0 || !File.Exists(output))
                throw new CatalogException("PRODUCT_IMAGE_INVALID");
            return await File.ReadAllBytesAsync(output, ct);
        }
        catch (System.ComponentModel.Win32Exception)
        {
            throw new CatalogException("IMAGE_PROCESSOR_UNAVAILABLE", 503);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new CatalogException("IMAGE_PROCESSOR_UNAVAILABLE", 503);
        }
        finally
        {
            try
            {
                if (!process.HasExited)
                    process.Kill(entireProcessTree: true);
            }
            catch (InvalidOperationException) { }
            File.Delete(source);
            File.Delete(output);
            Workers.Release();
        }
    }
}
