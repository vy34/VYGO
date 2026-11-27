import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'

const stripCount = 24
const strips = Array.from({ length: stripCount }, (_, index) => index)

/** A flexible leaf: integrate the position of each strip along the paper's curve. */
export default function GuideTurningSheet({
  direction,
  front,
  back,
  onComplete,
}: {
  direction: 'next' | 'previous'
  front: ReactNode
  back: ReactNode
  onComplete: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = root.current
    if (!element) return
    const width = element.clientWidth
    const height = element.clientHeight
    const parts = [...element.querySelectorAll<HTMLElement>('.guide-paper-strip')]
    const shadow = element.querySelector<HTMLElement>('.guide-paper-shadow')!
    const sign = direction === 'next' ? 1 : -1
    const segment = width / stripCount
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let started: number | undefined
    for (const part of parts) {
      part.style.width = `${segment + 0.65}px`
      part.style.height = `${height}px`
      part.querySelectorAll<HTMLElement>('.guide-paper-content').forEach((content) => {
        content.style.width = `${width}px`
        content.style.height = `${height}px`
      })
    }
    const draw = (now: number) => {
      started ??= now
      const time = reduced ? 1 : Math.min((now - started) / 1050, 1)
      const progress = time * time * (3 - 2 * time)
      const curl = Math.sin(Math.PI * progress) * 1.12
      let x = sign === 1 ? 0 : width
      let z = 0
      parts.forEach((part, index) => {
        const u = (index + 0.5) / stripCount
        // The free edge trails the spine, so the leaf bows in the turn direction.
        const angle = Math.PI * progress - curl * (2 * u - 1)
        const rotation = -sign * angle
        const dx = sign * Math.cos(angle) * segment
        const dz = Math.sin(angle) * segment
        const originX = sign === 1 ? x : x + dx
        const originZ = sign === 1 ? z : z + dz
        part.style.transform = `translate3d(${originX}px,0,${originZ}px) rotateY(${rotation}rad)`
        part.style.setProperty('--paper-shade', `${Math.abs(Math.sin(angle)) * 0.22}`)
        const frontContent = part.querySelector<HTMLElement>('.guide-paper-front .guide-paper-content')!
        const backContent = part.querySelector<HTMLElement>('.guide-paper-back .guide-paper-content')!
        const frontIndex = sign === 1 ? index : stripCount - index - 1
        frontContent.style.left = `${-frontIndex * segment}px`
        backContent.style.left = `${-(stripCount - frontIndex - 1) * segment}px`
        x += dx
        z += dz
      })
      shadow.style.opacity = `${Math.sin(Math.PI * progress) * 0.28}`
      shadow.style.transform = `translateX(${(x - (sign === 1 ? 0 : width)) * 0.42}px) scaleX(${0.3 + Math.sin(Math.PI * progress) * 0.7})`
      if (time < 1) frame = requestAnimationFrame(draw)
      else onComplete()
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [direction, onComplete])
  return (
    <div ref={root} className="guide-turning-sheet" aria-hidden="true" inert>
      <div className="guide-paper-shadow" />
      {strips.map((index) => (
        <div className="guide-paper-strip" key={index}>
          <div className="guide-paper-front">
            <div className="guide-paper-content">{front}</div>
          </div>
          <div className="guide-paper-back">
            <div className="guide-paper-content">{back}</div>
          </div>
        </div>
      ))}
    </div>
  )
}
