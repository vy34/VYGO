using System.Text;
using System.Text.Json;
using Anthropic;
using Anthropic.Exceptions;
using Anthropic.Models.Beta.Messages;
using VYGO.Api.Features.Assistant.Contracts;

namespace VYGO.Api.Features.Assistant.Services;

/// <summary>
/// Thin wrapper over the Anthropic SDK. Every assistant feature asks for a JSON object constrained by a schema
/// (structured outputs), so callers never parse free text. Configuration:
/// <c>Assistant:Anthropic:ApiKey</c> (or the ANTHROPIC_API_KEY environment variable),
/// <c>Assistant:Model</c> (default claude-opus-5-5) and <c>Assistant:Enabled</c> (default true when a key exists).
/// </summary>
public sealed class ClaudeJsonClient : ILanguageModelClient
{
    private const string DefaultModel = "claude-opus-5-5";
    private readonly AnthropicClient? client;
    private readonly ILogger<ClaudeJsonClient> logger;

    public ClaudeJsonClient(IConfiguration configuration, ILogger<ClaudeJsonClient> logger)
    {
        this.logger = logger;
        var key = configuration["Assistant:Anthropic:ApiKey"];
        if (string.IsNullOrWhiteSpace(key))
            key = Environment.GetEnvironmentVariable("ANTHROPIC_API_KEY");
        Model = configuration["Assistant:Model"] is { Length: > 0 } configured ? configured : DefaultModel;
        if (!string.IsNullOrWhiteSpace(key) && configuration.GetValue("Assistant:Enabled", true))
            client = new AnthropicClient { ApiKey = key };
    }

    public string Provider => "Anthropic";

    public bool Enabled => client is not null;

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
        if (client is null)
            throw new AssistantException("ASSISTANT_NOT_CONFIGURED", 503);
        BetaMessage response;
        try
        {
            response = await client.Beta.Messages.Create(
                new MessageCreateParams
                {
                    Model = Model,
                    MaxTokens = maxTokens,
                    // A policy decline is re-served by the model's default fallback inside the same call.
                    Betas = ["server-side-fallback-2026-07-01"],
                    Fallbacks = new Default(),
                    System = system,
                    OutputConfig = new BetaOutputConfig
                    {
                        Effort = effort == AssistantEffort.Low ? Effort.Low : Effort.Medium,
                        Format = new BetaJsonOutputFormat { Schema = new Dictionary<string, JsonElement>(schema) },
                    },
                    Messages = [new BetaUserMessageParam { Content = user }],
                },
                ct
            );
        }
        catch (AnthropicRateLimitException error)
        {
            logger.LogWarning(error, "Claude rate limit reached");
            throw new AssistantException("ASSISTANT_BUSY", 429);
        }
        catch (Anthropic4xxException error)
        {
            // Bad key, unknown model or an invalid request: a configuration problem, not the user's fault.
            logger.LogError(error, "Claude rejected the assistant request");
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }
        catch (Anthropic5xxException error)
        {
            logger.LogWarning(error, "Claude server error");
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }
        catch (AnthropicIOException error)
        {
            logger.LogWarning(error, "Claude connection failed");
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }
        catch (AnthropicApiException error)
        {
            logger.LogError(error, "Claude request failed");
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }

        var stop = response.StopReason?.ToString();
        if (stop == "refusal")
            throw new AssistantException("ASSISTANT_DECLINED", 422);
        if (stop == "max_tokens")
        {
            logger.LogWarning("Claude output reached max_tokens ({MaxTokens})", maxTokens);
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }
        var text = new StringBuilder();
        foreach (var block in response.Content)
            if (block.TryPickText(out var part))
                text.Append(part.Text);
        try
        {
            using var document = JsonDocument.Parse(text.ToString());
            return document.RootElement.Clone();
        }
        catch (JsonException error)
        {
            logger.LogError(error, "Claude returned JSON that could not be parsed");
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }
    }
}
