using System.Text.RegularExpressions;

namespace VYGO.Api.Features.Suppliers.Contracts;

public static class YouTubeVideo
{
    public static string? Normalize(string value)
    {
        if (
            !Uri.TryCreate(value.Trim(), UriKind.Absolute, out var url)
            || url.Scheme is not ("https" or "http")
            || !string.IsNullOrEmpty(url.UserInfo)
            || !url.IsDefaultPort
        )
            return null;
        var host = url.Host.ToLowerInvariant();
        var parts = url.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries);
        string? id = null;
        if (host is "youtu.be" or "www.youtu.be" && parts.Length == 1)
            id = parts[0];
        else if (
            host
            is "youtube.com"
                or "www.youtube.com"
                or "m.youtube.com"
                or "youtube-nocookie.com"
                or "www.youtube-nocookie.com"
        )
        {
            if (url.AbsolutePath == "/watch")
            {
                foreach (var pair in url.Query.TrimStart('?').Split('&'))
                {
                    var query = pair.Split('=', 2);
                    if (Uri.UnescapeDataString(query[0]) == "v" && query.Length == 2)
                    {
                        id = Uri.UnescapeDataString(query[1]);
                        break;
                    }
                }
            }
            else if (parts.Length == 2 && parts[0] is "embed" or "shorts" or "live")
                id = parts[1];
        }
        return id is not null && Regex.IsMatch(id, @"\A[A-Za-z0-9_-]{11}\z")
            ? $"https://www.youtube.com/watch?v={id}"
            : null;
    }
}
