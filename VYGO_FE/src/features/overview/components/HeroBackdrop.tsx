import { useEffect, useRef } from 'react'

const poster = '/images/overview/hero-sprout-341309.webp'
const source = '/videos/sprout-growth-341309.mp4'

export default function HeroBackdrop() {
  const backdropRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const backdrop = backdropRef.current
    const video = videoRef.current
    if (!backdrop || !video) return
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection
    let visible = false
    let disposed = false

    const updatePlayback = () => {
      const enabled = !reducedMotion.matches && !connection?.saveData
      if (!enabled) {
        video.pause()
        if (video.hasAttribute('src')) {
          video.removeAttribute('src')
          video.load()
        }
        delete video.dataset.ready
        return
      }
      if (!visible || document.hidden) {
        video.pause()
        return
      }
      // Avoid requesting the video for reduced-motion or data-saving visitors.
      if (!video.hasAttribute('src')) video.src = source
      void video
        .play()
        .then(() => {
          if (disposed || !visible || document.hidden) video.pause()
        })
        .catch(() => {
          /* The poster remains visible if autoplay is unavailable. */
        })
    }

    const observer =
      'IntersectionObserver' in window
        ? new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting
            updatePlayback()
          })
        : null
    if (observer) observer.observe(backdrop)
    else visible = true
    updatePlayback()
    reducedMotion.addEventListener('change', updatePlayback)
    connection?.addEventListener('change', updatePlayback)
    document.addEventListener('visibilitychange', updatePlayback)
    return () => {
      disposed = true
      observer?.disconnect()
      reducedMotion.removeEventListener('change', updatePlayback)
      connection?.removeEventListener('change', updatePlayback)
      document.removeEventListener('visibilitychange', updatePlayback)
      video.pause()
    }
  }, [])

  return (
    <div className="hero-backdrop" ref={backdropRef}>
      <div className="hero-backdrop-media" aria-hidden="true">
        <img
          className="hero-backdrop-poster"
          src={poster}
          alt=""
          width="1600"
          height="892"
          fetchPriority="high"
          decoding="async"
        />
        <video
          ref={videoRef}
          className="hero-backdrop-video"
          muted
          loop
          playsInline
          preload="none"
          poster={poster}
          tabIndex={-1}
          onPlaying={(event) => {
            event.currentTarget.dataset.ready = 'true'
          }}
          onError={(event) => {
            delete event.currentTarget.dataset.ready
          }}
        />
      </div>
    </div>
  )
}
