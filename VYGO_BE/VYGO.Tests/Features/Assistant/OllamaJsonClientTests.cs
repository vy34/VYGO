using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using VYGO.Api.Features.Assistant.Contracts;
using VYGO.Api.Features.Assistant.Services;
using Xunit;

namespace VYGO.Tests.Features.Assistant;

public sealed class OllamaJsonClientTests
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

    private sealed class ThrowingHandler : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            throw new HttpRequestException("connection refused");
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

    private static OllamaJsonClient Create(
        HttpMessageHandler handler,
        string? url = "http://127.0.0.1:11434/",
        string? apiKey = null
    ) =>
        new(
            new Factory(handler),
            new ConfigurationBuilder()
                .AddInMemoryCollection(
                    new Dictionary<string, string?>
                    {
                        ["Assistant:Ollama:Url"] = url,
                        ["Assistant:Ollama:ApiKey"] = apiKey,
                    }
                )
                .Build(),
            NullLogger<OllamaJsonClient>.Instance
        );

    private static string Chat(string content, string reason = "stop") =>
        JsonSerializer.Serialize(
            new
            {
                model = OllamaJsonClient.DefaultModel,
                message = new { role = "assistant", content },
                done = true,
                done_reason = reason,
            }
        );

    [Fact]
    public async Task Returns_schema_json_and_sends_schema_as_format()
    {
        var handler = new FakeHandler(HttpStatusCode.OK, Chat("""{"a":"xin chào"}"""));
        var client = Create(handler);
        var json = await client.CompleteAsync("sys", "user", Schema, AssistantEffort.Medium, 500, default);

        Assert.Equal("xin chào", json.GetProperty("a").GetString());
        Assert.Equal("Ollama", client.Provider);
        Assert.Equal("qwen2.5:7b", client.Model);
        Assert.Equal("http://127.0.0.1:11434/api/chat", handler.RequestUri!.ToString());
        Assert.Null(handler.Authorization);
        using var sent = JsonDocument.Parse(handler.RequestBody!);
        var root = sent.RootElement;
        Assert.Equal("qwen2.5:7b", root.GetProperty("model").GetString());
        Assert.False(root.GetProperty("stream").GetBoolean());
        Assert.Equal("object", root.GetProperty("format").GetProperty("type").GetString());
        Assert.Equal("system", root.GetProperty("messages")[0].GetProperty("role").GetString());
        Assert.Equal(0, root.GetProperty("options").GetProperty("temperature").GetInt32());
        Assert.Equal(500, root.GetProperty("options").GetProperty("num_predict").GetInt32());
    }

    [Fact]
    public async Task Sends_bearer_token_only_when_configured()
    {
        var handler = new FakeHandler(HttpStatusCode.OK, Chat("""{"a":"x"}"""));
        await Create(handler, apiKey: "proxy-key").CompleteAsync("s", "u", Schema, AssistantEffort.Low, 100, default);
        Assert.Equal("Bearer proxy-key", handler.Authorization);
    }

    [Theory]
    [InlineData(HttpStatusCode.NotFound, "ASSISTANT_UNAVAILABLE")] // model not pulled
    [InlineData(HttpStatusCode.ServiceUnavailable, "ASSISTANT_BUSY")] // queue full
    [InlineData(HttpStatusCode.InternalServerError, "ASSISTANT_UNAVAILABLE")]
    public async Task Maps_http_errors(HttpStatusCode status, string code)
    {
        var error = await Assert.ThrowsAsync<AssistantException>(() =>
            Create(new FakeHandler(status, """{"error":"x"}"""))
                .CompleteAsync("s", "u", Schema, AssistantEffort.Low, 100, default)
        );
        Assert.Equal(code, error.Code);
    }

    [Fact]
    public async Task Maps_truncated_or_invalid_output_and_connection_failure()
    {
        foreach (var body in new[] { Chat("""{"a":"cut""", "length"), Chat("not json"), Chat("[1]"), "{}" })
        {
            var error = await Assert.ThrowsAsync<AssistantException>(() =>
                Create(new FakeHandler(HttpStatusCode.OK, body))
                    .CompleteAsync("s", "u", Schema, AssistantEffort.Low, 100, default)
            );
            Assert.Equal("ASSISTANT_UNAVAILABLE", error.Code);
        }
        var offline = await Assert.ThrowsAsync<AssistantException>(() =>
            Create(new ThrowingHandler()).CompleteAsync("s", "u", Schema, AssistantEffort.Low, 100, default)
        );
        Assert.Equal("ASSISTANT_UNAVAILABLE", offline.Code);
    }

    [Fact]
    public async Task Disabled_without_url()
    {
        var client = Create(new FakeHandler(HttpStatusCode.OK, "{}"), url: "");
        Assert.False(client.Enabled);
        var error = await Assert.ThrowsAsync<AssistantException>(() =>
            client.CompleteAsync("s", "u", Schema, AssistantEffort.Low, 100, default)
        );
        Assert.Equal("ASSISTANT_NOT_CONFIGURED", error.Code);
    }
}
