using System.ComponentModel.DataAnnotations;
using System.Text.Json;

namespace VYGO.Api.Features.Assistant.Contracts;

/// <summary>QuotationAi: the quotation assistant writes texts with a language model (prices work without it).</summary>
public sealed record AssistantStatusResponse(bool Translation, bool QuotationAi);

public sealed class ChatTranslationRequest
{
    [Required, RegularExpression("^(vi|en)$")]
    public string Target { get; init; } = "vi";
}

/// <summary>MessageId is the chat message id or the sales-document event id, as a string.</summary>
public sealed record MessageTranslationResponse(string MessageId, string Target, string SourceLanguage, string Text);

public sealed class AssistantException(string code, int status) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}

public enum AssistantEffort
{
    Low,
    Medium,
}

/// <summary>
/// Sends one prompt to the configured language model (local Ollama by default, or Claude; see
/// <c>Assistant:Provider</c>) and returns the JSON object that matches the given schema.
/// </summary>
public interface ILanguageModelClient
{
    /// <summary>"Ollama" or "Anthropic".</summary>
    string Provider { get; }

    bool Enabled { get; }

    /// <summary>Model id used for requests; stored with translations for traceability.</summary>
    string Model { get; }

    Task<JsonElement> CompleteAsync(
        string system,
        string user,
        IReadOnlyDictionary<string, JsonElement> schema,
        AssistantEffort effort,
        int maxTokens,
        CancellationToken ct
    );
}

/// <summary>Plain machine translation (OPUS-MT service or Google Translate), used for chat without an LLM.</summary>
public interface IMachineTranslator
{
    /// <summary>Provider name used in <c>Assistant:TranslationProvider</c>: "OpusMt" or "Google".</summary>
    string Provider { get; }

    /// <summary>Stored with each translation for traceability.</summary>
    string Model { get; }

    bool Enabled { get; }

    /// <returns>Detected source language ("vi", "en" or "other") and the translation.</returns>
    Task<(string SourceLanguage, string Text)> TranslateAsync(string text, string target, CancellationToken ct);
}

public interface IChatTranslationService
{
    bool Enabled { get; }

    Task<MessageTranslationResponse> TranslateAsync(
        Guid actor,
        Guid conversationId,
        long messageId,
        string target,
        CancellationToken ct
    );

    Task<MessageTranslationResponse> TranslateDocumentMessageAsync(
        Guid actor,
        Guid documentId,
        Guid eventId,
        string target,
        CancellationToken ct
    );

    /// <summary>Translates public content (products, storefronts); callers enforce visibility themselves.</summary>
    Task<MessageTranslationResponse> TranslateSourceAsync(
        string kind,
        string sourceId,
        string text,
        string target,
        CancellationToken ct
    );
}
