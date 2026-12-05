import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode, UIEvent } from 'react'
import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { overviewMessages } from '../i18n/overviewMessages'
import { solutionsMessages } from '../i18n/solutionsMessages'
import type { SolutionId } from '../i18n/solutionsMessages'
import '../styles/SolutionsShowcase.css'

const autoplayDelay = 6000
const autoplayVisibilityThreshold = 0.35
const reducedMotionQuery = '(prefers-reduced-motion: reduce)'
const wrapSlides = 2
const stageId = 'solution-slides'
const usesScrollTimeline =
  typeof CSS !== 'undefined' &&
  typeof CSS.registerProperty === 'function' &&
  CSS.supports('animation-timeline: scroll(self inline)') &&
  CSS.supports('animation-duration: auto')

const scenePhotos = [
  { position: 'landscape', src: '/images/solutions/scene-rice-harvest.webp' },
  { position: 'upper-left', src: '/images/solutions/scene-orange-orchard.webp' },
  { position: 'upper-right', src: '/images/solutions/scene-tomatoes-peppers.webp' },
  { position: 'lower-left', src: '/images/solutions/scene-tea-harvest.webp' },
  { position: 'lower-right', src: '/images/solutions/scene-incense-drying.webp' },
]

const solutionPhotos: Record<SolutionId, string> = {
  'supplier-profile': '/images/solutions/scene-tea-harvest.webp',
  'purchase-request': '/images/solutions/fresh-harvest.jpg',
  verification: '/images/solutions/scene-orange-orchard.webp',
  quotation: '/images/solutions/peppercorns.jpg',
  matching: '/images/solutions/produce-exchange.jpg',
  'trade-order': '/images/solutions/scene-rice-harvest.webp',
}

function SolutionSlide({ id, active = false, cloned = false }: { id: SolutionId; active?: boolean; cloned?: boolean }) {
  const { locale } = useLocale()
  const ui = solutionsMessages[locale]
  const detail = ui.items[id]
  const trust = overviewMessages[locale].trust
  const titleId = cloned ? undefined : `solution-title-${id}`
  const action =
    id === 'verification' ? 'trust' : ['supplier-profile', 'matching'].includes(id) ? 'suppliers' : 'process'
  const actionLabel = (
    <>
      {ui.actions[action]}
      <OverviewIcon name="arrow" size={19} />
    </>
  )

  return (
    <div
      className="solution-slide"
      id={cloned ? undefined : `solution-panel-${id}`}
      role="group"
      aria-labelledby={titleId}
      aria-hidden={!active}
      inert={!active}
      tabIndex={active ? 0 : -1}
    >
      <div className="solution-story">
        <h3 id={titleId}>{detail.label}</h3>
        <p className="solution-description">{detail.summary}</p>
        <ul className="solution-benefits">
          {detail.benefits.map((benefit) => (
            <li key={benefit}>
              <span className="solution-benefit-icon">
                <OverviewIcon name="check" size={13} />
              </span>
              {benefit}
            </li>
          ))}
        </ul>
        {action === 'suppliers' ? (
          <Link className="solution-action" to="/suppliers">
            {actionLabel}
          </Link>
        ) : (
          <a className="solution-action" href={action === 'trust' ? '#trust' : '#how-it-works'}>
            {actionLabel}
          </a>
        )}
      </div>
      <div className="solution-visual">
        <div className="solution-art" aria-hidden="true">
          <img src={solutionPhotos[id]} alt="" loading="lazy" decoding="async" />
          <div className="solution-thumbnail-caption">
            <OverviewIcon name="arrow" size={18} />
            <span>{detail.label}</span>
          </div>
        </div>
        {id === 'verification' && (
          <div className="solution-levels">
            <h4>
              <OverviewIcon name="shield" size={19} />
              {ui.verificationLevels}
            </h4>
            <dl>
              {trust.levels.map(({ code, label }) => (
                <div key={code}>
                  <dt>{code}</dt>
                  <dd>{label}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </div>
  )
}

function setTrackPosition(viewport: HTMLDivElement, position?: number) {
  if (usesScrollTimeline) return
  viewport.style.setProperty('--solutions-position', String(position ?? viewport.scrollLeft / viewport.clientWidth))
}

export default function SolutionsShowcase({ children }: { children: ReactNode }) {
  const { locale } = useLocale()
  const copy = overviewMessages[locale]
  const ui = solutionsMessages[locale]
  const cards = copy.cards
  const slides = [...cards.slice(-wrapSlides), ...cards, ...cards.slice(0, wrapSlides)]
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [playing, setPlaying] = useState(() => !window.matchMedia(reducedMotionQuery).matches)
  const [visible, setVisible] = useState(false)
  const [touching, setTouching] = useState(false)
  const track = useRef<HTMLDivElement>(null)
  const scrollTimer = useRef<number | undefined>(undefined)
  const playbackLabel = playing ? ui.carousel.pause : ui.carousel.play
  const previousIndex = (selectedIndex + cards.length - 1) % cards.length
  const nextIndex = (selectedIndex + 1) % cards.length

  useLayoutEffect(() => {
    const viewport = track.current
    if (!viewport) return

    const firstSlide = viewport.children[wrapSlides]
    if (firstSlide instanceof HTMLElement) viewport.scrollTo({ left: firstSlide.offsetLeft, behavior: 'instant' })
    setTrackPosition(viewport, wrapSlides)

    const explorer = viewport.closest<HTMLElement>('.solutions-explorer')
    const visuals = viewport.querySelectorAll<HTMLElement>('.solution-visual')
    const updateLayout = () => {
      setTrackPosition(viewport)
      if (explorer) {
        explorer.parentElement?.style.setProperty('--solutions-explorer-height', `${explorer.offsetHeight}px`)
      }
      for (const visual of visuals) {
        const card = visual.offsetParent
        if (card instanceof HTMLElement) {
          visual.style.setProperty('--preview-center-x', `${card.clientWidth / 2 - visual.offsetLeft}px`)
          visual.style.setProperty('--preview-center-y', `${card.clientHeight / 2 - visual.offsetTop}px`)
        }
      }
    }
    updateLayout()

    if (window.location.hash === `#${stageId}`) {
      document.getElementById(stageId)?.scrollIntoView({ block: 'start', behavior: 'instant' })
    }

    const observer = new ResizeObserver(updateLayout)
    observer.observe(viewport)
    if (explorer) observer.observe(explorer)
    visuals.forEach((visual) => observer.observe(visual))
    return () => observer.disconnect()
  }, [])

  useEffect(() => () => window.clearTimeout(scrollTimer.current), [])

  useEffect(() => {
    const viewport = track.current
    if (!viewport) return

    const reducedMotion = window.matchMedia(reducedMotionQuery)
    const stopForReducedMotion = () => {
      if (reducedMotion.matches) setPlaying(false)
    }
    reducedMotion.addEventListener('change', stopForReducedMotion)

    const coveringSection = viewport.closest('.solutions-explorer')?.nextElementSibling
    const updateVisibility = () => {
      const { top, bottom, height } = viewport.getBoundingClientRect()
      const coverTop = coveringSection?.getBoundingClientRect().top ?? window.innerHeight
      const visibleHeight = Math.min(bottom, coverTop, window.innerHeight) - Math.max(top, 0)
      setVisible(height > 0 && visibleHeight >= height * autoplayVisibilityThreshold)
    }

    const observer =
      'IntersectionObserver' in window
        ? new IntersectionObserver(updateVisibility, { threshold: [0, autoplayVisibilityThreshold] })
        : null
    updateVisibility()
    observer?.observe(viewport)
    window.addEventListener('scroll', updateVisibility, { passive: true })
    window.addEventListener('resize', updateVisibility)
    return () => {
      reducedMotion.removeEventListener('change', stopForReducedMotion)
      observer?.disconnect()
      window.removeEventListener('scroll', updateVisibility)
      window.removeEventListener('resize', updateVisibility)
    }
  }, [])

  const moveSlide = useCallback((direction: -1 | 1) => {
    const viewport = track.current
    if (!viewport) return

    const position = Math.round(viewport.scrollLeft / viewport.clientWidth)
    const slide = viewport.children[position + direction]
    if (slide instanceof HTMLElement) {
      viewport.scrollTo({
        left: slide.offsetLeft,
        behavior: window.matchMedia(reducedMotionQuery).matches ? 'instant' : 'smooth',
      })
    }
  }, [])

  useEffect(() => {
    if (!playing || !visible || touching) return

    let timer: number | undefined
    const schedule = () => {
      window.clearInterval(timer)
      if (!document.hidden) timer = window.setInterval(() => moveSlide(1), autoplayDelay)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [moveSlide, playing, selectedIndex, touching, visible])

  function syncSelection(viewport: HTMLDivElement) {
    window.clearTimeout(scrollTimer.current)
    const position = Math.round(viewport.scrollLeft / viewport.clientWidth)
    const slide = viewport.children[position]
    if (!(slide instanceof HTMLElement) || Math.abs(viewport.scrollLeft - slide.offsetLeft) >= 2) return

    const index = (position - wrapSlides + cards.length) % cards.length
    const originalPosition = index + wrapSlides
    // Keep both neighboring cards visible when the track wraps.
    if (position !== originalPosition) {
      const original = viewport.children[originalPosition]
      if (original instanceof HTMLElement) viewport.scrollTo({ left: original.offsetLeft, behavior: 'instant' })
    }
    setTrackPosition(viewport, originalPosition)
    setSelectedIndex(index)
  }

  function handleScroll(event: UIEvent<HTMLDivElement>) {
    const viewport = event.currentTarget
    setTrackPosition(viewport)
    window.clearTimeout(scrollTimer.current)
    scrollTimer.current = window.setTimeout(() => syncSelection(viewport), 120)
  }

  return (
    <section className="solutions-showcase" id="solutions" aria-labelledby="solutions-title">
      <div className="solutions-scene">
        <div className="solutions-scene-frame">
          <div className="solutions-scene-gallery" aria-hidden="true">
            {scenePhotos.map(({ position, src }) => (
              <img
                key={src}
                className={`solutions-scene-photo is-${position}`}
                src={src}
                alt=""
                loading="lazy"
                decoding="async"
              />
            ))}
          </div>
          <div className="solutions-heading">
            <p className="home-chapter-label">{copy.nav.solutions}</p>
            <h2 id="solutions-title" className="home-heading">
              {ui.title} <em>{ui.accent}</em>
            </h2>
            <p className="solutions-description">{ui.description}</p>
          </div>
        </div>
      </div>
      <div
        className="solutions-explorer overview-container"
        role="group"
        aria-roledescription={ui.carousel.role}
        aria-label={copy.nav.solutions}
        onFocusCapture={(event) => {
          if (event.target.matches(':focus-visible')) setPlaying(false)
        }}
      >
        <div className="solutions-stage" id={stageId} data-home-reveal>
          <div
            id="solution-detail"
            className="solutions-track"
            ref={track}
            data-scroll-timeline={usesScrollTimeline ? '' : undefined}
            style={{ '--solutions-last-slot': slides.length - 1 } as CSSProperties}
            onTouchStart={() => setTouching(true)}
            onTouchEnd={() => setTouching(false)}
            onTouchCancel={() => setTouching(false)}
            onScroll={handleScroll}
            onScrollEnd={(event) => syncSelection(event.currentTarget)}
          >
            {slides.map(({ id }, position) => (
              <div
                className="solution-slot"
                key={`${position}-${id}`}
                style={{ '--solution-slot': position } as CSSProperties}
              >
                <div className="solution-position">
                  <div className="solution-card">
                    <SolutionSlide
                      id={id}
                      active={position === selectedIndex + wrapSlides}
                      cloned={position < wrapSlides || position >= cards.length + wrapSlides}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <button
            className="solution-side-button is-previous"
            type="button"
            aria-label={`${ui.carousel.previous} · ${ui.items[cards[previousIndex].id].label}`}
            aria-controls="solution-detail"
            onClick={() => moveSlide(-1)}
          />
          <button
            className="solution-side-button is-next"
            type="button"
            aria-label={`${ui.carousel.next} · ${ui.items[cards[nextIndex].id].label}`}
            aria-controls="solution-detail"
            onClick={() => moveSlide(1)}
          />
        </div>
        <div className="solutions-toolbar" data-home-reveal>
          <p className="solutions-count" role="status" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
            <span className="sr-only">{ui.items[cards[selectedIndex].id].label} · </span>
            <strong>{selectedIndex + 1}</strong> / {cards.length}
          </p>
          <div className="solutions-controls">
            <button
              type="button"
              className="solutions-playback"
              aria-label={playbackLabel}
              title={playbackLabel}
              aria-controls="solution-detail"
              onClick={() => setPlaying((current) => !current)}
            >
              <OverviewIcon name={playing ? 'pause' : 'play'} size={19} />
            </button>
            <button
              type="button"
              className="solutions-previous"
              aria-label={ui.carousel.previous}
              aria-controls="solution-detail"
              onClick={() => moveSlide(-1)}
            >
              <OverviewIcon name="arrow" size={20} />
            </button>
            <button
              type="button"
              className="solutions-next"
              aria-label={ui.carousel.next}
              aria-controls="solution-detail"
              onClick={() => moveSlide(1)}
            >
              <OverviewIcon name="arrow" size={20} />
            </button>
          </div>
        </div>
      </div>
      {children}
    </section>
  )
}
