using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using VYGO.Api.Features.Assistant.Contracts;

namespace VYGO.Api.Features.Assistant.Services;

/// <summary>
/// xAI Grok through its Chat Completions API with structured outputs (<c>response_format: json_schema</c>), so
/// callers get the same schema-constrained JSON as from the other clients. Configuration (section
/// <c>Assistant:Grok</c>): <c>ApiKey</c> (or the XAI_API_KEY environment variable), <c>Model</c>, optional
/// <c>BaseUrl</c> and <c>TimeoutSeconds</c>.
/// </summary>
public sealed class GrokJsonClient : ILanguageModelClient
{
    public const string HttpClientName = "Grok";
    public const string DefaultModel = "grok-4-fast-non-reasoning";
    private const string DefaultBaseUrl = "https://api.x.ai/v1";
    private readonly IHttpClientFactory httpClients;
    private readonly ILogger<GrokJsonClient> logger;
    private readonly string? apiKey;
    private readonly string baseUrl;

    public GrokJsonClient(IHttpClientFactory httpClients, IConfiguration configuration, ILogger<GrokJsonClient> logger)
    {
        this.httpClients = httpClients;
        this.logger = logger;
        var key = configuration["Assistant:Grok:ApiKey"];
        if (string.IsNullOrWhiteSpace(key))
            key = Environment.GetEnvironmentVariable("XAI_API_KEY");
        if (!string.IsNullOrWhiteSpace(key) && configuration.GetValue("Assistant:Enabled", true))
            apiKey = key.Trim();
        Model = configuration["Assistant:Grok:Model"] is { Length: > 0 } model ? model.Trim() : DefaultModel;
        baseUrl = (configuration["Assistant:Grok:BaseUrl"] is { Length: > 0 } url ? url : DefaultBaseUrl)
            .Trim()
            .TrimEnd('/');
    }

    public string Provider => "Grok";

    public bool Enabled => apiKey is not null;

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
        if (apiKey is null)
            throw new AssistantException("ASSISTANT_NOT_CONFIGURED", 503);

        var body = new JsonObject
        {
            ["model"] = Model,
            ["max_tokens"] = maxTokens,
            ["temperature"] = 0,
            ["messages"] = new JsonArray(
                new JsonObject { ["role"] = "system", ["content"] = system },
                new JsonObject { ["role"] = "user", ["content"] = user }
            ),
            ["response_format"] = new JsonObject
            {
                ["type"] = "json_schema",
                ["json_schema"] = new JsonObject
                {
                    ["name"] = "result",
                    ["strict"] = true,
                    ["schema"] = JsonSerializer.SerializeToNode(schema),
                },
            },
        };

        using var request = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/chat/completions")
        {
            Content = JsonContent.Create(body),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);

        HttpResponseMessage response;
        try
        {
            response = await httpClients.CreateClient(HttpClientName).SendAsync(request, ct);
        }
        catch (HttpRequestException error)
        {
            logger.LogWarning(error, "Grok connection failed");
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }
        catch (TaskCanceledException error) when (!ct.IsCancellationRequested)
        {
            logger.LogWarning(error, "Grok request timed out");
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }

        using (response)
        {
            var payload = await response.Content.ReadAsStringAsync(ct);
            if (!response.IsSuccessStatusCode)
            {
                // The error body never contains the key; it explains bad keys, unknown models, credits and schemas.
                var detail = payload.Length > 1000 ? payload[..1000] : payload;
                if (response.StatusCode == HttpStatusCode.TooManyRequests)
                {
                    logger.LogWarning("Grok rate limit reached: {Detail}", detail);
                    throw new AssistantException("ASSISTANT_BUSY", 429);
                }
                logger.LogError(
                    "Grok rejected the assistant request ({Status}): {Detail}",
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
            var choice = document.RootElement.GetProperty("choices")[0];
            var finish = choice.TryGetProperty("finish_reason", out var f) ? f.GetString() : null;
            var message = choice.GetProperty("message");
            if (
                finish == "content_filter"
                || (message.TryGetProperty("refusal", out var refusal) && refusal.ValueKind == JsonValueKind.String)
            )
                throw new AssistantException("ASSISTANT_DECLINED", 422);
            if (finish == "length")
            {
                logger.LogWarning("Grok output reached max_tokens ({MaxTokens})", maxTokens);
                throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
            }
            var content = message.GetProperty("content").GetString() ?? "";
            using var result = JsonDocument.Parse(content);
            if (result.RootElement.ValueKind != JsonValueKind.Object)
                throw new JsonException("Expected a JSON object.");
            return result.RootElement.Clone();
        }
        catch (Exception error)
            when (error
                    is JsonException
                        or KeyNotFoundException
                        or InvalidOperationException
                        or IndexOutOfRangeException
            )
        {
            logger.LogError(error, "Grok returned a response that could not be parsed");
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }
    }
}
