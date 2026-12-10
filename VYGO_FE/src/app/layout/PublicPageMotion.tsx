import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'

/** Smooth public pages only; forms and workspaces keep their native scrolling. */
export default function PublicPageMotion() {
  const { pathname, hash, key, state } = useLocation()
  const scroller = useRef<Lenis | null>(null)
  const scrollToTop = state?.scrollToTop === true

  useLayoutEffect(() => {
    if (!scrollToTop) return
    if (scroller.current) scroller.current.scrollTo(0, { immediate: true })
    else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [key, scrollToTop])

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => {
      scroller.current?.destroy()
      scroller.current = null
      if (reducedMotion.matches) return

      scroller.current = new Lenis({
        autoRaf: true,
        ...(pathname === '/'
          ? { duration: 0.8, easing: (progress: number) => 1 - (1 - progress) ** 2.5 }
          : { lerp: 0.12 }),
        smoothWheel: true,
        syncTouch: false,
        anchors: true,
        allowNestedScroll: true,
        stopInertiaOnNavigate: true,
        prevent: (node) => node.matches('textarea, select, [contenteditable="true"], [role="dialog"], dialog'),
      })
    }

    updateMotion()
    reducedMotion.addEventListener('change', updateMotion)
    return () => {
      reducedMotion.removeEventListener('change', updateMotion)
      scroller.current?.destroy()
      scroller.current = null
    }
  }, [pathname])

  useEffect(() => {
    if (!hash) return
    const frame = requestAnimationFrame(() => {
      let id: string
      try {
        id = decodeURIComponent(hash.slice(1))
      } catch {
        return
      }
      const target = document.getElementById(id)
      if (!target) return
      if (scroller.current) scroller.current.scrollTo(target)
      else target.scrollIntoView({ block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [pathname, hash])

  return null
}
