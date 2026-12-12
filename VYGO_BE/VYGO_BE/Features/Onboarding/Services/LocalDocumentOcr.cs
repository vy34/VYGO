using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Onboarding.Contracts;

namespace VYGO.Api.Features.Onboarding.Services;

public sealed class LocalDocumentOcr(IConfiguration configuration) : IDocumentOcr
{
    public async Task<DocumentOcrResult> ReadAsync(string privatePath, CancellationToken ct)
    {
        var (status, output) = await RunAsync(privatePath, null, ct);
        if (status != "Read")
            return new(status);
        var text = output.TryGetProperty("text", out var value) ? value.GetString() ?? "" : "";
        return string.IsNullOrWhiteSpace(text) ? new("Unreadable") : new("Read", text);
    }

    internal async Task<(int Page, string Image)?> RenderPageAsync(string privatePath, int page, CancellationToken ct)
    {
        var (status, output) = await RunAsync(privatePath, page, ct);
        return
            status == "Read"
            && output.TryGetProperty("page", out var number)
            && number.TryGetInt32(out var renderedPage)
            && renderedPage == (page == 0 ? 1 : page)
            && output.TryGetProperty("image", out var image)
            && image.GetString() is { Length: > 0 and <= 5_000_000 } encoded
            ? (renderedPage, encoded)
            : null;
    }

    private async Task<(string Status, JsonElement Output)> RunAsync(
        string privatePath,
        int? page,
        CancellationToken ct
    )
    {
        var configured = configuration["Documents:Ocr:ScriptPath"];
        var directory = new DirectoryInfo(Directory.GetCurrentDirectory());
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "scripts", "document-ocr.py")))
            directory = directory.Parent;
        var script =
            configured ?? (directory is null ? "" : Path.Combine(directory.FullName, "scripts", "document-ocr.py"));
        if (!File.Exists(script))
            return ("OcrUnavailable", default);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(page.HasValue ? 8 : 40));
        var start = new ProcessStartInfo(configuration["Documents:Ocr:PythonPath"] ?? "python")
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        start.ArgumentList.Add(script);
        start.ArgumentList.Add(privatePath);
        if (page.HasValue)
            start.ArgumentList.Add(page.Value.ToString(CultureInfo.InvariantCulture));
        using var process = new Process { StartInfo = start };
        try
        {
            if (!process.Start())
                return ("OcrUnavailable", default);
            var stdout = process.StandardOutput.ReadToEndAsync(timeout.Token);
            var stderr = process.StandardError.ReadToEndAsync(timeout.Token);
            await process.WaitForExitAsync(timeout.Token);
            var output = await stdout;
            await stderr;
            using var json = JsonDocument.Parse(output);
            if (json.RootElement.ValueKind != JsonValueKind.Object)
                return ("Unreadable", default);
            if (process.ExitCode == 0)
                return ("Read", json.RootElement.Clone());
            var unavailable =
                json.RootElement.TryGetProperty("error", out var error)
                && error.ValueKind == JsonValueKind.String
                && error.GetString() == "OCR_UNAVAILABLE";
            return (unavailable ? "OcrUnavailable" : "Unreadable", default);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return ("OcrUnavailable", default);
        }
        catch (System.ComponentModel.Win32Exception)
        {
            return ("OcrUnavailable", default);
        }
        catch (JsonException)
        {
            return ("Unreadable", default);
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
