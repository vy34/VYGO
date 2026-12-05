import { useEffect, useId, useRef } from 'react'
import type { CSSProperties } from 'react'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { connectionMessages } from '../i18n/connectionMessages'
import '../styles/ConnectionExplorer.css'

// Equirectangular coordinates shared with the generated world map.
// These are illustrative destinations, independent of the supplier market filters.
const destinations = [
  { id: 'US', x: 244, y: 146, vi: 'Hoa Kỳ', en: 'USA', path: 'M876 235C690 95 445 90 244 146' },
  { id: 'EU', x: 571, y: 111, vi: 'Châu Âu', en: 'Europe', path: 'M876 235Q735 60 571 111' },
  { id: 'RU', x: 780, y: 80, vi: 'Nga', en: 'Russia', path: 'M876 235C870 105 840 35 780 80' },
  { id: 'CN', x: 865, y: 170, vi: 'Trung Quốc', en: 'China', path: 'M876 235Q838 190 865 170' },
  { id: 'KR', x: 936, y: 152, vi: 'Hàn Quốc', en: 'Korea', path: 'M876 235Q890 130 936 152' },
  { id: 'JP', x: 976, y: 165, vi: 'Nhật Bản', en: 'Japan', path: 'M876 235Q956 110 976 165' },
  { id: 'AF', x: 620, y: 300, vi: 'Châu Phi', en: 'Africa', path: 'M876 235Q730 195 620 300' },
  { id: 'AU', x: 962, y: 365, vi: 'Úc', en: 'Australia', path: 'M876 235Q958 240 962 365' },
] as const
const routeVisibilityThreshold = 0.2

export default function ConnectionExplorer() {
  const { locale } = useLocale()
  const copy = connectionMessages[locale]
  const sceneRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const section = sceneRef.current
    const scene = section?.querySelector('.connection-scene')
    if (!section || !scene) return
    const canObserve = 'IntersectionObserver' in window
    let visible = !canObserve
    const updateMotion = () => {
      section.dataset.motion = visible && !document.hidden ? 'running' : 'paused'
    }
    const observer = canObserve
      ? new IntersectionObserver(
          ([entry]) => {
            visible = entry.intersectionRatio >= routeVisibilityThreshold
            updateMotion()
          },
          { threshold: routeVisibilityThreshold },
        )
      : null
    observer?.observe(scene)
    updateMotion()
    document.addEventListener('visibilitychange', updateMotion)
    return () => {
      observer?.disconnect()
      document.removeEventListener('visibilitychange', updateMotion)
    }
  }, [])
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const titleId = `connection-title-${id}`
  const titleArcId = `connection-title-arc-${id}`
  const descriptionId = `connection-description-${id}`

  return (
    <section
      ref={sceneRef}
      id="connections"
      className="connection-explorer"
      data-motion="paused"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      tabIndex={-1}
    >
      <h2 id={titleId} className="connection-heading">
        <span className="sr-only">{copy.mapLabel}</span>
        <svg viewBox="0 0 1000 230" aria-hidden="true" className="connection-heading-arc">
          <defs>
            <path id={titleArcId} d="M24 214 Q500 -94 976 214" />
          </defs>
          <text textAnchor="middle">
            <textPath href={`#${titleArcId}`} startOffset="50%">
              {copy.mapLabel}
            </textPath>
          </text>
        </svg>
      </h2>
      <p id={descriptionId} className="sr-only">
        {copy.illustration}
      </p>
      <div className="connection-scene">
        <div className="connection-map-stage">
          <svg className="connection-world-map" viewBox="0 0 1100 460" fill="none" aria-hidden="true">
            <defs>
              <pattern id={`map-dots-${id}`} width="7" height="7" patternUnits="userSpaceOnUse">
                <circle cx="3.5" cy="3.5" r="1.6" fill="var(--connection-map-dot)" />
              </pattern>
              <mask
                id={`map-land-${id}`}
                x="0"
                y="0"
                width="1100"
                height="460"
                maskUnits="userSpaceOnUse"
                style={{ maskType: 'alpha' }}
              >
                <image href="/images/connection/world-map.svg" width="1100" height="460" />
              </mask>
            </defs>
            <rect
              className="connection-map-land"
              width="1100"
              height="460"
              fill={`url(#map-dots-${id})`}
              mask={`url(#map-land-${id})`}
            />
            <g className="connection-route-underlays">
              {destinations.map((destination) => (
                <path key={destination.id} d={destination.path} className="connection-route-underlay" />
              ))}
            </g>
            {destinations.map((destination, index) => (
              <g
                key={destination.id}
                className="connection-map-route"
                style={{ '--route-delay': `${index * 0.35}s` } as CSSProperties}
              >
                <path d={destination.path} className="connection-route-base" />
                <path d={destination.path} className="connection-route-active" pathLength="100" />
                <path d={destination.path} className="connection-route-particle" pathLength="100" />
              </g>
            ))}
          </svg>
          <div className="connection-markets">
            {destinations.map((destination, index) => (
              <span
                key={destination.id}
                className={`connection-market connection-market-${destination.id}`}
                style={
                  {
                    '--point-x': `${destination.x / 11}%`,
                    '--point-y': `${destination.y / 4.6}%`,
                    '--route-delay': `${index * 0.35}s`,
                  } as CSSProperties
                }
              >
                <span className="connection-market-pin" aria-hidden="true" />
                <span className="connection-market-label">{destination[locale]}</span>
              </span>
            ))}
            <span
              className="connection-market connection-market-VN"
              style={{ '--point-x': `${876 / 11}%`, '--point-y': `${235 / 4.6}%` } as CSSProperties}
            >
              <span className="connection-market-pin" aria-hidden="true" />
              <span className="connection-market-label">{copy.markets.VN.short}</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}
