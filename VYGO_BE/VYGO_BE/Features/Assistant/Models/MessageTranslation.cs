namespace VYGO.Api.Features.Assistant.Models;

/// <summary>Where a translated message comes from.</summary>
public static class TranslationSources
{
    /// <summary>A <c>SupplierChatMessage</c>; the source id is its numeric id.</summary>
    public const string SupplierChat = "SupplierChat";

    /// <summary>A "Message" event on a sales document (quotation, contract, order); the source id is the event GUID.</summary>
    public const string SalesDocument = "SalesDocument";

    /// <summary>A public product text; the source id is "{product id N}:{field path}", e.g. "…:spec.0.value".</summary>
    public const string Product = "Product";

    /// <summary>A public storefront text; the source id is "{profile id N}:{field path}", e.g. "…:gallery.2.caption".</summary>
    public const string Storefront = "Storefront";
}

/// <summary>
/// A stored AI translation, so each message is translated (and paid for) at most once per language.
/// <see cref="SourceHash"/> is the SHA-256 of the translated text: if the source text ever changes, the stored
/// translation no longer matches and is replaced.
/// </summary>
public sealed class MessageTranslation
{
    public long Id { get; set; }
    public string SourceKind { get; set; } = "";
    public string SourceId { get; set; } = "";
    public string Target { get; set; } = "";
    public string SourceLanguage { get; set; } = "";
    public string SourceHash { get; set; } = "";
    public string Text { get; set; } = "";
    public string Model { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; }
}
