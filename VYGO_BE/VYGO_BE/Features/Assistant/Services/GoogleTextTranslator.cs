using System.Net.Http.Json;
using System.Text.Json;
using VYGO.Api.Features.Assistant.Contracts;

namespace VYGO.Api.Features.Assistant.Services;

/// <summary>
/// Google Cloud Translation (Basic, v2) for chat messages. Uses the same key as supplier-profile translation:
/// <c>Translation:Google:ApiKey</c>. The source language is detected by Google.
/// </summary>
public sealed class GoogleTextTranslator(
    HttpClient http,
    IConfiguration configuration,
    ILogger<GoogleTextTranslator> logger
) : IMachineTranslator
{
    public const string Name = "google-translate-v2";

    public string Provider => "Google";

    public string Model => Name;

    public bool Enabled => !string.IsNullOrWhiteSpace(configuration["Translation:Google:ApiKey"]);

    public async Task<(string SourceLanguage, string Text)> TranslateAsync(
        string text,
        string target,
        CancellationToken ct
    )
    {
        var apiKey = configuration["Translation:Google:ApiKey"];
        if (string.IsNullOrWhiteSpace(apiKey))
            throw new AssistantException("ASSISTANT_NOT_CONFIGURED", 503);
        try
        {
            // Keep the key out of URLs and HTTP request logs.
            using var request = new HttpRequestMessage(
                HttpMethod.Post,
                "https://translation.googleapis.com/language/translate/v2"
            );
            request.Headers.Add("X-Goog-Api-Key", apiKey);
            request.Content = JsonContent.Create(
                new
                {
                    q = new[] { text },
                    target,
                    format = "text",
                }
            );
            using var response = await http.SendAsync(request, ct);
            if ((int)response.StatusCode == 429)
                throw new AssistantException("ASSISTANT_BUSY", 429);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Google Translate returned {Status}", (int)response.StatusCode);
                throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
            }
            using var json = await JsonDocument.ParseAsync(
                await response.Content.ReadAsStreamAsync(ct),
                cancellationToken: ct
            );
            var item = json.RootElement.GetProperty("data").GetProperty("translations")[0];
            // format=text returns plain text, but decode defensively as the supplier translation does.
            var translated = System
                .Net.WebUtility.HtmlDecode(item.GetProperty("translatedText").GetString() ?? "")
                .Trim();
            if (translated.Length == 0)
                throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
            var detected = item.TryGetProperty("detectedSourceLanguage", out var language)
                ? language.GetString()
                : null;
            return (detected is "vi" or "en" ? detected : "other", translated);
        }
        catch (Exception error)
            when (error
                    is HttpRequestException
                        or JsonException
                        or KeyNotFoundException
                        or InvalidOperationException
                        or IndexOutOfRangeException
                || error is OperationCanceledException && !ct.IsCancellationRequested
            )
        {
            logger.LogWarning(error, "Google Translate request failed");
            throw new AssistantException("ASSISTANT_UNAVAILABLE", 503);
        }
    }
}
