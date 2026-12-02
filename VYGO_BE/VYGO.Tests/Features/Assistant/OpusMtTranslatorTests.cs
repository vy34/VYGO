using System.Net;
using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using VYGO.Api.Features.Assistant.Contracts;
using VYGO.Api.Features.Assistant.Services;
using Xunit;

namespace VYGO.Tests;

public sealed class OpusMtTranslatorTests
{
    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public HttpRequestMessage? Request { get; private set; }
        public string? Body { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Request = request;
            Body = request.Content is null ? null : await request.Content.ReadAsStringAsync(ct);
            return respond(request);
        }
    }

    private static (OpusMtTranslator Translator, StubHandler Handler) Create(
        Func<HttpRequestMessage, HttpResponseMessage> respond,
        string? url = "http://127.0.0.1:8085/",
        string? apiKey = null
    )
    {
        var handler = new StubHandler(respond);
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(
                new Dictionary<string, string?> { ["Assistant:OpusMt:Url"] = url, ["Assistant:OpusMt:ApiKey"] = apiKey }
            )
            .Build();
        return (
            new OpusMtTranslator(new HttpClient(handler), configuration, NullLogger<OpusMtTranslator>.Instance),
            handler
        );
    }

    private static HttpResponseMessage Json(string json, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    [Fact]
    public async Task Posts_text_and_target_and_reads_the_translation()
    {
        var (translator, handler) = Create(
            _ =>
                Json(
                    """{"sourceLanguage":"vi","text":"We can deliver 20 tons.","model":"Helsinki-NLP/opus-mt-vi-en"}"""
                ),
            apiKey: "secret"
        );

        var (source, text) = await translator.TranslateAsync("Chúng tôi giao được 20 tấn.", "en", default);

        Assert.Equal("vi", source);
        Assert.Equal("We can deliver 20 tons.", text);
        Assert.Equal("http://127.0.0.1:8085/translate", handler.Request!.RequestUri!.ToString());
        Assert.Equal("secret", Assert.Single(handler.Request.Headers.GetValues("X-Api-Key")));
        Assert.Contains("\"target\":\"en\"", handler.Body);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not a url")]
    [InlineData("ftp://host")]
    public void Is_disabled_without_a_valid_http_url(string? url)
    {
        var (translator, _) = Create(_ => Json("{}"), url);
        Assert.False(translator.Enabled);
    }

    [Fact]
    public async Task Maps_a_stopped_or_failing_service_to_assistant_unavailable()
    {
        var (down, _) = Create(_ => throw new HttpRequestException("connection refused"));
        var (failing, _) = Create(_ => Json("""{"detail":"loading"}""", HttpStatusCode.ServiceUnavailable));
        var (empty, _) = Create(_ => Json("""{"sourceLanguage":"vi","text":"  "}"""));

        foreach (var translator in new[] { down, failing, empty })
        {
            var error = await Assert.ThrowsAsync<AssistantException>(() =>
                translator.TranslateAsync("xin chào", "en", default)
            );
            Assert.Equal("ASSISTANT_UNAVAILABLE", error.Code);
        }
    }

    [Fact]
    public async Task Reports_unaccented_vietnamese_as_unsupported()
    {
        var (translator, _) = Create(_ =>
            Json("""{"detail":"UNACCENTED_VIETNAMESE"}""", HttpStatusCode.UnprocessableEntity)
        );

        var error = await Assert.ThrowsAsync<AssistantException>(() =>
            translator.TranslateAsync("ban can bao nhieu tan", "en", default)
        );

        Assert.Equal("TRANSLATION_UNSUPPORTED", error.Code);
        Assert.Equal(422, error.Status);
    }
}
