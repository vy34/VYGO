import { useEffect } from 'react'

/** Owns the first-paint overlay in index.html; routing never restarts it. */
export default function StartupScreen() {
  useEffect(() => {
    const overlay = document.getElementById('vygo-startup')
    const root = document.getElementById('root')
    if (!overlay || !root) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const previousOverflow = document.documentElement.style.overflow
    root.inert = true
    document.documentElement.style.overflow = 'hidden'
    let leaving = false
    let removalTimer: number | undefined

    const dismiss = () => {
      if (leaving) return
      leaving = true
      overlay.classList.add('vygo-startup--leaving')
      root.inert = false
      document.documentElement.style.overflow = previousOverflow
      removalTimer = window.setTimeout(() => overlay.remove(), reducedMotion ? 100 : 450)
    }
    // React has committed the page or its loading state. Reveal it on the next
    // frame instead of holding it behind a timer or waiting for unrelated media.
    const frame = window.requestAnimationFrame(dismiss)

    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(removalTimer)
      document.documentElement.style.overflow = previousOverflow
      root.inert = false
    }
  }, [])

  return null
}
