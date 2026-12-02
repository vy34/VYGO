using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using VYGO.Api.Features.Assistant.Contracts;

namespace VYGO.Api.Features.Assistant.Services;

/// <summary>
/// Calls the free, self-hosted VYGO translation service (Helsinki-NLP OPUS-MT, see VYGO_TRANSLATION/).
/// Configuration: <c>Assistant:OpusMt:Url</c> (e.g. http://127.0.0.1:8085 locally, or a Hugging Face Space URL)
/// and optional <c>Assistant:OpusMt:ApiKey</c>, sent as X-Api-Key when the service is public.
/// </summary>
public sealed class OpusMtTranslator(HttpClient http, IConfiguration configuration, ILogger<OpusMtTranslator> logger)
    : IMachineTranslator
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public string Provider => "OpusMt";

    public string Model => "opus-mt";

    private string Url => configuration["Assistant:OpusMt:Url"]?.Trim().TrimEnd('/') ?? "";

    public bool Enabled => Uri.TryCreate(Url, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https";

    public async Task<(string SourceLanguage, string Text)> TranslateAsync(
        string text,
        string target,
        CancellationToken ct
    )
    {
        if (!Enabled)
            throw new AssistantException("ASSISTANT_NOT_CONFIGURED", 503);
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, $"{Url}/translate");
            if (configuration["Assistant:OpusMt:ApiKey"] is { Length: > 0 } apiKey)
                request.Headers.Add("X-Api-Key", apiKey);
            request.Content = JsonContent.Create(new { text, target });
            using var response = await http.SendAsync(request, ct);
            if (response.StatusCode == HttpStatusCode.TooManyRequests)
                throw new AssistantException("ASSISTANT_BUSY", 429);
            // The service refuses unaccented Vietnamese rather than returning an unrelated translation.
            if (
                response.StatusCode == HttpStatusCode.UnprocessableEntity
                && (await response.Content.ReadAsStringAsync(ct)).Contains("UNACCENTED_VIETNAMESE")
            )
                throw new AssistantException("TRANSLATION_UNSUPPORTED", 422);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Translation service returned {Status}", (int)response.StatusCode);
                throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
            }
            var body = await response.Content.ReadFromJsonAsync<OpusMtResponse>(JsonOptions, ct);
            var translated = body?.Text?.Trim() ?? "";
            if (translated.Length == 0)
                throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
            return (body!.SourceLanguage is "vi" or "en" ? body.SourceLanguage : "other", translated);
        }
        catch (Exception error)
            when (error is HttpRequestException or JsonException or NotSupportedException
                || error is OperationCanceledException && !ct.IsCancellationRequested
            )
        {
            // Service stopped, still loading models, or asleep (free hosting): chat keeps working without it.
            logger.LogWarning(error, "Translation service request failed");
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }
    }

    private sealed record OpusMtResponse(string? SourceLanguage, string? Text, string? Model);
}
