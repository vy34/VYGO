using System.Diagnostics;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Onboarding.Contracts;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed class LocalDocumentOcr(IConfiguration configuration) : IDocumentOcr
{
    public async Task<DocumentOcrResult> ReadAsync(string privatePath, CancellationToken ct)
    {
        var configured = configuration["Documents:Ocr:ScriptPath"];
        var directory = new DirectoryInfo(Directory.GetCurrentDirectory());
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "scripts", "document-ocr.py")))
            directory = directory.Parent;
        var script =
            configured ?? (directory is null ? "" : Path.Combine(directory.FullName, "scripts", "document-ocr.py"));
        if (!File.Exists(script))
            return new("OcrUnavailable");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(40));
        var start = new ProcessStartInfo(configuration["Documents:Ocr:PythonPath"] ?? "python")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        start.ArgumentList.Add(script);
        start.ArgumentList.Add(privatePath);
        using var process = new Process { StartInfo = start };
        try
        {
            if (!process.Start())
                return new("OcrUnavailable");
            var stdout = process.StandardOutput.ReadToEndAsync(timeout.Token);
            var stderr = process.StandardError.ReadToEndAsync(timeout.Token);
            await process.WaitForExitAsync(timeout.Token);
            var output = await stdout;
            await stderr;
            using var json = JsonDocument.Parse(output);
            if (process.ExitCode != 0)
                return new(
                    json.RootElement.TryGetProperty("error", out var error) && error.GetString() == "OCR_UNAVAILABLE"
                        ? "OcrUnavailable"
                        : "Unreadable"
                );
            var text = json.RootElement.GetProperty("text").GetString() ?? "";
            return string.IsNullOrWhiteSpace(text) ? new("Unreadable") : new("Read", text);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return new("OcrUnavailable");
        }
        catch (System.ComponentModel.Win32Exception)
        {
            return new("OcrUnavailable");
        }
        catch (JsonException)
        {
            return new("Unreadable");
        }
        finally
        {
            try
            {
                if (!process.HasExited)
                    process.Kill(entireProcessTree: true);
            }
            catch (InvalidOperationException) { }
        }
    }
}
