import { useState } from 'react'
import { youtubeVideoId } from '../model/youtubeUrl'

export default function YouTubeVideo({
  url,
  title,
  preview = false,
}: {
  url: string
  title: string
  preview?: boolean
}) {
  const [playingId, setPlayingId] = useState<string | null>(null)
  const id = youtubeVideoId(url)
  if (!id) return null
  if (preview && playingId !== id)
    return (
      <button type="button" className="storefront-video-preview" onClick={() => setPlayingId(id)} aria-label={title}>
        <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" loading="lazy" />
        <span className="storefront-video-play" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="25" height="25" fill="currentColor">
            <path d="m9 5 11 7-11 7Z" />
          </svg>
        </span>
        <span className="storefront-video-caption">
          {title}
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d="M5 19 19 5M5 5h14v14" />
          </svg>
        </span>
      </button>
    )
  return (
    <iframe
      className="storefront-video"
      src={`https://www.youtube.com/embed/${id}${preview ? '?autoplay=1' : ''}`}
      title={title}
      loading="lazy"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
    />
  )
}
