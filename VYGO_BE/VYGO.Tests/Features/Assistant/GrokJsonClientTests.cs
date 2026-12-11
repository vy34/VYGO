using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using VYGO.Api.Features.Assistant.Contracts;
using VYGO.Api.Features.Assistant.Services;
using Xunit;

namespace VYGO.Tests.Features.Assistant;

public sealed class GrokJsonClientTests
{
    private sealed class FakeHandler(HttpStatusCode status, string body) : HttpMessageHandler
    {
        public string? RequestBody { get; private set; }
        public Uri? RequestUri { get; private set; }
        public string? Authorization { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            RequestBody = await request.Content!.ReadAsStringAsync(ct);
            RequestUri = request.RequestUri;
            Authorization = request.Headers.Authorization?.ToString();
            return new HttpResponseMessage(status)
            {
                Content = new StringContent(body, Encoding.UTF8, "application/json"),
            };
        }
    }

    private sealed class Factory(HttpMessageHandler handler) : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new(handler, disposeHandler: false);
    }

    private static readonly IReadOnlyDictionary<string, JsonElement> Schema = JsonDocument
        .Parse(
            """{"type":"object","additionalProperties":false,"required":["a"],"properties":{"a":{"type":"string"}}}"""
        )
        .RootElement.EnumerateObject()
        .ToDictionary(p => p.Name, p => p.Value.Clone());

    private static GrokJsonClient Create(FakeHandler handler, string? key = "xai-test") =>
        new(
            new Factory(handler),
            new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?> { ["Assistant:Grok:ApiKey"] = key })
                .Build(),
            NullLogger<GrokJsonClient>.Instance
        );

    private static string Completion(string? content, string finish = "stop", string? refusal = null) =>
        JsonSerializer.Serialize(
            new
            {
                choices = new[]
                {
                    new
                    {
                        finish_reason = finish,
                        message = new
                        {
                            role = "assistant",
                            content,
                            refusal,
                        },
                    },
                },
            }
        );

    [Fact]
    public async Task Returns_schema_json_and_sends_strict_schema()
    {
        var handler = new FakeHandler(HttpStatusCode.OK, Completion("""{"a":"xin chào"}"""));
        var client = Create(handler);
        var json = await client.CompleteAsync("sys", "user", Schema, AssistantEffort.Medium, 500, default);

        Assert.Equal("xin chào", json.GetProperty("a").GetString());
        Assert.Equal("Grok", client.Provider);
        Assert.Equal("https://api.x.ai/v1/chat/completions", handler.RequestUri!.ToString());
        Assert.Equal("Bearer xai-test", handler.Authorization);
        using var sent = JsonDocument.Parse(handler.RequestBody!);
        Assert.Equal(GrokJsonClient.DefaultModel, sent.RootElement.GetProperty("model").GetString());
        var format = sent.RootElement.GetProperty("response_format");
        Assert.Equal("json_schema", format.GetProperty("type").GetString());
        Assert.True(format.GetProperty("json_schema").GetProperty("strict").GetBoolean());
    }

    [Fact]
    public async Task Maps_rate_limit_refusal_truncation_and_errors()
    {
        async Task<string> Code(HttpStatusCode status, string body) =>
            (
                await Assert.ThrowsAsync<AssistantException>(() =>
                    Create(new FakeHandler(status, body))
                        .CompleteAsync("s", "u", Schema, AssistantEffort.Low, 100, default)
                )
            ).Code;

        Assert.Equal("ASSISTANT_BUSY", await Code(HttpStatusCode.TooManyRequests, "{}"));
        Assert.Equal("ASSISTANT_UNAVAILABLE", await Code(HttpStatusCode.Unauthorized, """{"error":"bad key"}"""));
        Assert.Equal("ASSISTANT_DECLINED", await Code(HttpStatusCode.OK, Completion(null, refusal: "no")));
        Assert.Equal("ASSISTANT_UNAVAILABLE", await Code(HttpStatusCode.OK, Completion("""{"a":""", "length")));
        Assert.Equal("ASSISTANT_UNAVAILABLE", await Code(HttpStatusCode.OK, Completion("not json")));
    }

    [Fact]
    public async Task Disabled_without_key()
    {
        var client = Create(new FakeHandler(HttpStatusCode.OK, "{}"), key: "");
        Assert.False(client.Enabled);
        var error = await Assert.ThrowsAsync<AssistantException>(() =>
            client.CompleteAsync("s", "u", Schema, AssistantEffort.Low, 100, default)
        );
        Assert.Equal("ASSISTANT_NOT_CONFIGURED", error.Code);
    }
}
