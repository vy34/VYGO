using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using VYGO.Api.Features.Assistant.Contracts;

namespace VYGO.Api.Features.Assistant.Services;

/// <summary>
/// Local language model served by Ollama (default model <c>qwen2.5:7b</c>). Uses <c>POST /api/chat</c> with the
/// JSON schema in <c>format</c>, so Ollama constrains decoding to the schema and callers get the same structured
/// JSON as from <see cref="ClaudeJsonClient"/>. No data leaves the server.
/// Configuration (section <c>Assistant:Ollama</c>):
/// <c>Url</c> (e.g. http://127.0.0.1:11434; empty disables the client), <c>Model</c>, <c>ContextLength</c>
/// (num_ctx, default 8192), <c>KeepAlive</c> (default 30m), <c>TimeoutSeconds</c> (default 180) and an optional
/// <c>ApiKey</c> sent as a Bearer token when Ollama sits behind an authenticating reverse proxy.
/// </summary>
public sealed class OllamaJsonClient : ILanguageModelClient
{
    public const string HttpClientName = "Ollama";
    public const string DefaultModel = "qwen2.5:7b";
    private readonly IHttpClientFactory httpClients;
    private readonly ILogger<OllamaJsonClient> logger;
    private readonly string? baseUrl;
    private readonly string? apiKey;
    private readonly int contextLength;
    private readonly string keepAlive;

    public OllamaJsonClient(
        IHttpClientFactory httpClients,
        IConfiguration configuration,
        ILogger<OllamaJsonClient> logger
    )
    {
        this.httpClients = httpClients;
        this.logger = logger;
        var url = configuration["Assistant:Ollama:Url"]?.Trim().TrimEnd('/');
        if (!string.IsNullOrEmpty(url) && configuration.GetValue("Assistant:Enabled", true))
            baseUrl = url;
        apiKey = configuration["Assistant:Ollama:ApiKey"] is { Length: > 0 } key ? key.Trim() : null;
        Model = configuration["Assistant:Ollama:Model"] is { Length: > 0 } model ? model.Trim() : DefaultModel;
        contextLength = Math.Clamp(configuration.GetValue("Assistant:Ollama:ContextLength", 8192), 2048, 131072);
        keepAlive = configuration["Assistant:Ollama:KeepAlive"] is { Length: > 0 } alive ? alive.Trim() : "30m";
    }

    public string Provider => "Ollama";

    public bool Enabled => baseUrl is not null;

    public string Model { get; }

    public async Task<JsonElement> CompleteAsync(
        string system,
        string user,
        IReadOnlyDictionary<string, JsonElement> schema,
        AssistantEffort effort,
        int maxTokens,
        CancellationToken ct
    )
    {
        if (baseUrl is null)
            throw new AssistantException("ASSISTANT_NOT_CONFIGURED", 503);

        var body = new JsonObject
        {
            ["model"] = Model,
            ["stream"] = false,
            ["keep_alive"] = keepAlive,
            ["format"] = JsonSerializer.SerializeToNode(schema),
            ["messages"] = new JsonArray(
                new JsonObject { ["role"] = "system", ["content"] = system },
                new JsonObject { ["role"] = "user", ["content"] = user }
            ),
            ["options"] = new JsonObject
            {
                // Extraction and translation should be deterministic, not creative.
                ["temperature"] = 0,
                ["num_ctx"] = contextLength,
                // The prompt shares the context window with the answer.
                ["num_predict"] = Math.Min(maxTokens, contextLength / 2),
            },
        };

        using var request = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/api/chat")
        {
            Content = JsonContent.Create(body),
        };
        if (apiKey is not null)
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);

        HttpResponseMessage response;
        try
        {
            response = await httpClients.CreateClient(HttpClientName).SendAsync(request, ct);
        }
        catch (HttpRequestException error)
        {
            logger.LogWarning(error, "Ollama is not reachable at {Url}; is `ollama serve` running?", baseUrl);
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }
        catch (TaskCanceledException error) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning(error, "Ollama request timed out (model {Model})", Model);
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }

        using (response)
        {
            var payload = await response.Content.ReadAsStringAsync(ct);
            if (!response.IsSuccessStatusCode)
            {
                var detail = payload.Length > 1000 ? payload[..1000] : payload;
                if (response.StatusCode == HttpStatusCode.NotFound)
                    logger.LogError(
                        "Ollama model {Model} is not installed; run `ollama pull {Model}`: {Detail}",
                        Model,
                        Model,
                        detail
                    );
                else if (response.StatusCode is HttpStatusCode.TooManyRequests or HttpStatusCode.ServiceUnavailable)
                {
                    // Ollama answers 503 when its request queue (OLLAMA_MAX_QUEUE) is full.
                    logger.LogWarning("Ollama is busy ({Status}): {Detail}", (int)response.StatusCode, detail);
                    throw new AssistantException("ASSISTANT_BUSY", 429);
                }
                else
                    logger.LogError(
                        "Ollama rejected the request ({Status}): {Detail}",
                        (int)response.StatusCode,
                        detail
                    );
                throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
            }
            return ParseContent(payload, maxTokens);
        }
    }

    private JsonElement ParseContent(string payload, int maxTokens)
    {
        try
        {
            using var document = JsonDocument.Parse(payload);
            var root = document.RootElement;
            if (root.TryGetProperty("done_reason", out var reason) && reason.GetString() == "length")
            {
                logger.LogWarning("Ollama output reached num_predict ({MaxTokens})", maxTokens);
                throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
            }
            var content = root.GetProperty("message").GetProperty("content").GetString() ?? "";
            using var result = JsonDocument.Parse(content);
            if (result.RootElement.ValueKind != JsonValueKind.Object)
                throw new JsonException("Expected a JSON object.");
            return result.RootElement.Clone();
        }
        catch (Exception error) when (error is JsonException or KeyNotFoundException or InvalidOperationException)
        {
            logger.LogError(error, "Ollama returned a response that could not be parsed");
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }
    }
}

/// <summary>
/// Picks the language-model client from <c>Assistant:Provider</c>: <c>Ollama</c> (default, local Qwen2.5),
/// <c>Grok</c> (xAI) or <c>Anthropic</c> (Claude).
/// </summary>
public static class AssistantProviderSelector
{
    public static ILanguageModelClient Select(IServiceProvider services)
    {
        var provider = services.GetRequiredService<IConfiguration>()["Assistant:Provider"]?.Trim() ?? "";
        if (provider.Equals("Grok", StringComparison.OrdinalIgnoreCase))
            return services.GetRequiredService<GrokJsonClient>();
        if (provider.Equals("Anthropic", StringComparison.OrdinalIgnoreCase))
            return services.GetRequiredService<ClaudeJsonClient>();
        return services.GetRequiredService<OllamaJsonClient>();
    }
}
