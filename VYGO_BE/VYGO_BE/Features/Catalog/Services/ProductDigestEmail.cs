using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Unicode;
using VYGO.Api.Features.Catalog.Models;

namespace VYGO.Api.Features.Catalog.Services;

internal static class ProductDigestEmail
{
    private static readonly HtmlEncoder Html = HtmlEncoder.Create(UnicodeRanges.All);
    private static readonly IReadOnlyDictionary<string, string> VietnameseUnits = new Dictionary<string, string>
    {
        ["tons"] = "tấn",
        ["boxes"] = "hộp",
        ["packs"] = "gói",
        ["cans"] = "lon",
        ["fruits"] = "trái",
        ["pieces"] = "sản phẩm",
        ["containers"] = "container",
    };

    public static string Render(
        IReadOnlyList<Product> products,
        ProductEmailSubscription subscription,
        string email,
        IConfiguration configuration
    )
    {
        var site = configuration["ProductEmail:WebsiteUrl"]!.TrimEnd('/');
        var api = configuration["ProductEmail:PublicApiUrl"]!.TrimEnd('/');
        var unsubscribe = $"{api}/api/v1/product-emails/unsubscribe/{subscription.UnsubscribeToken}";
        var vi = subscription.Locale == "vi";
        var culture = CultureInfo.GetCultureInfo(vi ? "vi-VN" : "en-US");
        var count = products.Count;
        var newProducts = vi ? $"{count} sản phẩm mới" : $"{count} new {(count == 1 ? "product" : "products")}";
        var subject = $"VYGO | {newProducts}";
        var greeting = vi ? "Chào bạn," : "Hello,";
        var intro = vi
            ? $"VYGO gửi bạn {newProducts} thuộc nhóm hàng bạn quan tâm."
            : $"VYGO found {newProducts} in the categories you source.";
        var supplier = vi ? "Nhà cung cấp" : "Supplier";
        var minimum = vi ? "Số lượng tối thiểu" : "Minimum order";
        var referencePrice = vi ? "Giá tham khảo" : "Reference price";
        var requestQuote = vi ? "Liên hệ để nhận báo giá" : "Contact the supplier for a quote";
        var view = vi ? "Xem sản phẩm" : "View product";
        var footer = vi
            ? "Bạn nhận email này vì sản phẩm phù hợp với nhu cầu mua hàng của bạn trên VYGO."
            : "You received this email because the product matches your sourcing interests on VYGO.";
        var optOut = vi ? "Hủy đăng ký nhận email" : "Unsubscribe";

        var listings = products
            .OrderBy(p => p.Id)
            .Select(p =>
            {
                var unit = vi ? VietnameseUnits.GetValueOrDefault(p.Unit, p.Unit) : p.Unit;
                var details = new List<string> { $"{supplier}: {p.Seller.DisplayName}" };
                if (unit.Length > 0)
                    details.Add($"{minimum}: {p.MinQuantity.ToString("#,##0.###", culture)} {unit}");
                if (p.ReferencePrice is { } price)
                {
                    var perUnit = unit.Length > 0 ? $"/{unit}" : "";
                    details.Add($"{referencePrice}: {price.ToString("#,##0.##", culture)} {p.Currency}{perUnit}");
                }
                else
                {
                    details.Add(requestQuote);
                }
                return (
                    Name: !vi && !string.IsNullOrWhiteSpace(p.NameEn) ? p.NameEn : p.NameVi,
                    Details: details,
                    Url: $"{site}/products/{p.Id}"
                );
            })
            .ToArray();
        var productHtml = string.Join(
            "\n",
            listings.Select(p =>
                $"""
                <p style="margin:0 0 18px;"><strong>{Html.Encode(p.Name)}</strong><br>
                {string.Join("<br>\n", p.Details.Select(Html.Encode))}<br>
                <a href="{Html.Encode(p.Url)}">{view}</a></p>
                """
            )
        );
        var unsubscribeLink = $"""<a href="{Html.Encode(unsubscribe)}">{optOut}</a>""";
        var html = $"""
            <!doctype html>
            <html lang="{(vi ? "vi" : "en")}">
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <title>{subject}</title>
            </head>
            <body>
              <div style="max-width:640px; padding:8px; font:16px/1.55 Arial,sans-serif; word-wrap:break-word;">
                <p style="margin:0 0 16px;">{greeting}</p>
                <p style="margin:0 0 16px;">{intro}</p>
                {productHtml}
                <p style="margin:20px 0 0; font-size:13px;">{footer}<br>{unsubscribeLink}</p>
              </div>
            </body>
            </html>
            """;
        var productText = string.Join(
            "\n\n",
            listings.Select(p => $"{p.Name}\n{string.Join("\n", p.Details)}\n{view}: {p.Url}")
        );
        return JsonSerializer.Serialize(
            new
            {
                from = configuration["ProductEmail:From"],
                to = new[] { email },
                subject,
                html,
                text = $"{greeting}\n\n{intro}\n\n{productText}\n\n{footer}\n{optOut}: {unsubscribe}",
                headers = new Dictionary<string, string>
                {
                    ["List-Unsubscribe"] = $"<{unsubscribe}>",
                    ["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click",
                },
            }
        );
    }
}
