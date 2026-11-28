export function youtubeVideoId(value: string): string | null {
  try {
    const url = new URL(value.trim())
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return null
    const host = url.hostname.toLowerCase()
    const segments = url.pathname.split('/').filter(Boolean)
    let id: string | null = null
    if (['youtu.be', 'www.youtu.be'].includes(host) && segments.length === 1) id = segments[0]
    else if (
      ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(
        host,
      )
    ) {
      if (url.pathname === '/watch') id = url.searchParams.get('v')
      else if (segments.length === 2 && ['embed', 'shorts', 'live'].includes(segments[0])) id = segments[1]
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null
  } catch {
    return null
  }
}
