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
        var subject = vi ? "VYGO | Thông báo sản phẩm mới" : "VYGO | New product update";
        var greeting = vi ? "Kính gửi Quý Doanh nghiệp," : "Dear VYGO Member,";
        var intro = vi
            ? $"VYGO trân trọng giới thiệu {newProducts} thuộc nhóm hàng Quý Doanh nghiệp quan tâm."
            : $"We are pleased to share {newProducts} in the categories relevant to your business.";
        var supplier = vi ? "Nhà cung cấp" : "Supplier";
        var minimum = vi ? "Số lượng tối thiểu" : "Minimum order";
        var referencePrice = vi ? "Giá tham khảo" : "Reference price";
        var requestQuote = vi ? "Liên hệ để nhận báo giá" : "Contact the supplier for a quote";
        var view = vi ? "Xem chi tiết sản phẩm" : "View product details";
        var thanks = vi
            ? "Xin chân thành cảm ơn Quý Doanh nghiệp đã tin tưởng và đồng hành cùng VYGO."
            : "Thank you for choosing VYGO.";
        var closing = vi ? "Trân trọng," : "Kind regards,";
        var signature = vi ? "Đội ngũ VYGO" : "The VYGO team";
        var optOut = vi ? "Hủy đăng ký nhận email" : "Unsubscribe";

        var listings = products
            .OrderBy(p => p.Id)
            .Select(p =>
            {
                var unit = vi ? VietnameseUnits.GetValueOrDefault(p.Unit, p.Unit) : p.Unit;
                var details = new List<string> { $"{supplier}: {p.Seller.DisplayName}" };
                if (unit.Length > 0)
                    details.Add($"{minimum}: {p.MinQuantity.ToString("#,##0.###", culture)} {unit}");
                var perUnit = unit.Length > 0 ? $"/{unit}" : "";
                details.Add(
                    p.ReferencePrice is { } price
                        ? $"{referencePrice}: {price.ToString("#,##0.##", culture)} {p.Currency}{perUnit}"
                        : requestQuote
                );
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
            {
                var name = Html.Encode(p.Name);
                var url = Html.Encode(p.Url);
                var details = string.Join("<br>\n", p.Details.Select(Html.Encode));
                return $"""
                <p style="margin:0 0 18px;">
                  <strong style="font-size:16px;">{name}</strong><br>
                  {details}<br>
                  <a style="color:#185b45; text-decoration:underline;" href="{url}">{view}</a>
                </p>
                """;
            })
        );
        var optOutUrl = Html.Encode(unsubscribe);
        var html = $"""
            <!doctype html>
            <html lang="{(vi ? "vi" : "en")}">
            <head>
              <meta charset="utf-8">
              <meta name="viewport" content="width=device-width, initial-scale=1">
              <title>{subject}</title>
            </head>
            <body style="margin:0;">
              <div style="max-width:560px; padding:12px; font:15px/1.55 Arial,sans-serif; color:#262b28; word-wrap:break-word; overflow-wrap:anywhere;">
                <p style="margin:0 0 12px;">{greeting}</p>
                <p style="margin:0 0 18px;">{intro}</p>
                {productHtml}
                <p style="margin:0 0 12px;">{thanks}</p>
                <p style="margin:0 0 18px;">{closing}<br><strong>{signature}</strong></p>
                <p style="margin:0; font-size:12px;">
                  <a style="color:#58625c; text-decoration:underline;" href="{optOutUrl}">{optOut}</a>
                </p>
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
                text = $"{greeting}\n\n{intro}\n\n{productText}\n\n{thanks}\n\n{closing}\n{signature}\n\n{optOut}: {unsubscribe}",
                headers = new Dictionary<string, string>
                {
                    ["List-Unsubscribe"] = $"<{unsubscribe}>",
                    ["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click",
                },
            }
        );
    }
}
