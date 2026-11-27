using System.Buffers.Binary;
using System.Net.Sockets;
using System.Text;
using Microsoft.Extensions.Configuration;
using VYGO.Api.Features.Onboarding.Contracts;

namespace VYGO.Api.Features.Onboarding.Services;

// Local adapter supports development. Deployments require a production private-storage adapter.
public sealed class LocalL3EvidenceStore(IConfiguration configuration) : IL3EvidenceStore
{
    public bool ProductionReady => false;
    private string Root =>
        Path.GetFullPath(
            configuration["L3:StoragePath"]
                ?? Path.Combine(
                    configuration["Documents:StoragePath"]
                        ?? Path.Combine(Directory.GetCurrentDirectory(), "private-documents"),
                    "l3"
                )
        );

    public async Task PutAsync(Guid id, byte[] bytes, CancellationToken ct)
    {
        Directory.CreateDirectory(Root);
        await using var file = new FileStream(
            Path.Combine(Root, id.ToString("N")),
            FileMode.CreateNew,
            FileAccess.Write,
            FileShare.None
        );
        await file.WriteAsync(bytes, ct);
    }

    public async Task<byte[]> ReadAsync(Guid id, CancellationToken ct)
    {
        try
        {
            return await File.ReadAllBytesAsync(Path.Combine(Root, id.ToString("N")), ct);
        }
        catch (FileNotFoundException)
        {
            throw new OnboardingException("L3_FILE_MISSING", 409);
        }
        catch (DirectoryNotFoundException)
        {
            throw new OnboardingException("L3_FILE_MISSING", 409);
        }
    }
}

// ClamAV INSTREAM: fail closed. No endpoint accepts a client-provided scan verdict.
public sealed class ClamAvL3Scanner(IConfiguration configuration) : IL3EvidenceScanner
{
    public bool Configured => !string.IsNullOrWhiteSpace(configuration["L3:ClamAv:Host"]);

    public async Task<string> ScanAsync(byte[] bytes, CancellationToken ct)
    {
        if (!Configured)
            return "Pending";
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        try
        {
            using var client = new TcpClient();
            await client.ConnectAsync(
                configuration["L3:ClamAv:Host"]!,
                configuration.GetValue("L3:ClamAv:Port", 3310),
                timeout.Token
            );
            await using var stream = client.GetStream();
            await stream.WriteAsync(Encoding.ASCII.GetBytes("zINSTREAM\0"), timeout.Token);
            var length = new byte[4];
            for (var offset = 0; offset < bytes.Length; offset += 65536)
            {
                var count = Math.Min(65536, bytes.Length - offset);
                BinaryPrimitives.WriteInt32BigEndian(length, count);
                await stream.WriteAsync(length, timeout.Token);
                await stream.WriteAsync(bytes.AsMemory(offset, count), timeout.Token);
            }
            await stream.WriteAsync(new byte[4], timeout.Token);
            var reply = new List<byte>();
            var buffer = new byte[256];
            while (reply.Count < 4096)
            {
                var count = await stream.ReadAsync(buffer, timeout.Token);
                if (count == 0)
                    break;
                reply.AddRange(buffer.Take(count));
                if (buffer.Take(count).Contains((byte)0))
                    break;
            }
            var result = Encoding.UTF8.GetString(reply.ToArray()).TrimEnd('\0', '\r', '\n');
            return result == "stream: OK" ? "Clean"
                : result.EndsWith(" FOUND", StringComparison.Ordinal) ? "Infected"
                : "Pending";
        }
        catch (SocketException)
        {
            return "Pending";
        }
        catch (IOException)
        {
            return "Pending";
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return "Pending";
        }
    }
}
