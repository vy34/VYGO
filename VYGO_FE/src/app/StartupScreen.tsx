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
    let minimumElapsed = false
    let pageLoaded = document.readyState === 'complete'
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
    const onLoad = () => {
      pageLoaded = true
      if (minimumElapsed) dismiss()
    }
    const minimumTimer = window.setTimeout(() => {
      minimumElapsed = true
      if (pageLoaded) dismiss()
    }, reducedMotion ? 100 : 1750)
    // Slow media or external resources must never leave the app blocked.
    const maximumTimer = window.setTimeout(dismiss, reducedMotion ? 500 : 4500)
    window.addEventListener('load', onLoad, { once: true })

    return () => {
      window.clearTimeout(minimumTimer)
      window.clearTimeout(maximumTimer)
      window.clearTimeout(removalTimer)
      window.removeEventListener('load', onLoad)
      document.documentElement.style.overflow = previousOverflow
      root.inert = false
    }
  }, [])

  return null
}
