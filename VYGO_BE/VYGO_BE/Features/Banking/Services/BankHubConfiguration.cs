using Microsoft.Extensions.Hosting;

namespace VYGO.Api.Features.Banking.Services;

public static class BankHubConfiguration
{
    // Provider dashboards and CLI read APIs can return display masks, not usable secrets.
    public static bool IsMasked(string? value) =>
        value != null
        && (
            value.Contains("**", StringComparison.Ordinal)
            || value.Contains("\u2022\u2022", StringComparison.Ordinal)
            || value.Contains("\u25cf\u25cf", StringComparison.Ordinal)
            || value.Equals("[REDACTED]", StringComparison.OrdinalIgnoreCase)
        );

    public static void Validate(IConfiguration configuration, IHostEnvironment? environment = null)
    {
        if (!configuration.GetValue<bool>("BankHub:Enabled"))
            return;
        foreach (
            var key in new[] { "ClientId", "ClientSecret", "IpnApiKey", "EventSecretKey", "CompletionRedirectUri" }
        )
            if (string.IsNullOrWhiteSpace(configuration["BankHub:" + key]))
                throw new InvalidOperationException("Configure BankHub:" + key + " before enabling bank automation.");
        foreach (var key in new[] { "ClientSecret", "IpnApiKey", "EventSecretKey" })
            if (IsMasked(configuration["BankHub:" + key]))
                throw new InvalidOperationException(
                    "BankHub:"
                        + key
                        + " contains a redacted display value. Configure the original secret; do not copy a masked value from the provider CLI or dashboard."
                );
        if (
            !Uri.TryCreate(configuration["BankHub:CompletionRedirectUri"], UriKind.Absolute, out var redirect)
            || redirect.Scheme != Uri.UriSchemeHttps
                && !(
                    environment?.IsDevelopment() == true && redirect.Scheme == Uri.UriSchemeHttp && redirect.IsLoopback
                )
        )
            throw new InvalidOperationException(
                "BankHub:CompletionRedirectUri must be an HTTPS URL of this frontend, or an HTTP loopback URL in Development."
            );
    }
}
