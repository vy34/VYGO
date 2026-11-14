import { useId, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { useLocale } from '../i18n/LocaleProvider'
import { connectionMessages } from '../i18n/connectionMessages'
import type { ConnectionMarket } from '../i18n/connectionMessages'
import { connectionMapRegions } from './connectionMapData'
import OverviewIcon from './OverviewIcon'
import './ConnectionExplorer.css'

const markets: ConnectionMarket[] = ['US', 'EU', 'VN']
// Equirectangular coordinates shared with the generated world map.
const points = { US: [244, 146], EU: [571, 111], VN: [873.4, 203] } as const
const routes: Record<ConnectionMarket, string> = {
  US: 'M876 235C811 14 428 -30 244 146',
  EU: 'M876 235C832 83 673 23 571 111',
  VN: 'M876 235C856 228 859 210 873.4 203',
}

export default function ConnectionExplorer() {
  const { locale } = useLocale()
  const copy = connectionMessages[locale]
  const [market, setMarket] = useState<ConnectionMarket>('EU')
  const [paused, setPaused] = useState(false)
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const titleId = `connection-title-${id}`
  const marketTitleId = `connection-market-title-${id}`
  const destination = `/suppliers?${new URLSearchParams({ market })}`

  return <section className={`connection-explorer overview-panel${paused ? ' is-paused' : ''}`} aria-labelledby={titleId}>
    <h2 id={titleId} className="sr-only">{copy.mapLabel}</h2>

    <div className="connection-scene">
      <div className="connection-map-toolbar">
        <span className="connection-map-caption"><OverviewIcon name="globe" size={15} />{copy.mapLabel}</span>
        <button className="connection-motion-toggle" type="button" onClick={() => setPaused(value => !value)} aria-pressed={paused} aria-label={paused ? copy.resume : copy.pause}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">{paused ? <path d="M4 2.5v11L13 8Z" /> : <><rect x="4" y="3" width="3" height="10" rx=".5" /><rect x="9" y="3" width="3" height="10" rx=".5" /></>}</svg>
          <span>{paused ? copy.resume : copy.pause}</span>
        </button>
      </div>

      <div className="connection-map-stage">
        <svg className="connection-world-map" viewBox="0 0 1100 460" fill="none" aria-hidden="true">
          <defs>
            <pattern id={`map-grid-${id}`} width="91.67" height="76.67" patternUnits="userSpaceOnUse"><path d="M91.67 0H0V76.67" stroke="#809d96" strokeOpacity=".11" strokeWidth=".7" /></pattern>
            <radialGradient id={`map-glow-${id}`}><stop stopColor="#d5e7d1" stopOpacity=".38" /><stop offset="1" stopColor="#d5e7d1" stopOpacity="0" /></radialGradient>
          </defs>
          <rect width="1100" height="460" fill={`url(#map-grid-${id})`} />
          <ellipse cx="850" cy="225" rx="260" ry="220" fill={`url(#map-glow-${id})`} />
          <image className="connection-map-land" href="/images/connection/world-map.svg" width="1100" height="460" />
          {markets.map(value => <path key={value} d={connectionMapRegions[value]} className={`connection-region${value === market ? ' is-selected' : ''}${value === 'VN' ? ' is-origin' : ''}`} />)}
          <g className="connection-ocean-labels"><text x="385" y="232">{copy.oceans.atlantic}</text><text x="702" y="345">{copy.oceans.indian}</text><text x="125" y="241">{copy.oceans.pacific}</text></g>
          {markets.map(value => <g key={value} className={`connection-map-route${value === market ? ' is-selected' : ''}`}>
            <path d={routes[value]} className="connection-route-base" />
            <path d={routes[value]} className="connection-route-active" pathLength="100" />
            <path d={routes[value]} className="connection-route-particle" pathLength="100" />
          </g>)}
          {markets.map(value => <g key={value} className={`connection-map-point${value === market ? ' is-selected' : ''}`}>
            <circle cx={points[value][0]} cy={points[value][1]} r="15" className="connection-point-halo" />
            <circle cx={points[value][0]} cy={points[value][1]} r="5" className="connection-point-core" />
          </g>)}
          <circle cx="876" cy="235" r="21" className="connection-origin-halo" />
          <circle cx="876" cy="235" r="10" fill="var(--overview-accent)" fillOpacity=".15" />
          <circle cx="876" cy="235" r="5.5" fill="var(--overview-brand)" stroke="#fff" strokeWidth="1.5" />
          <g className="connection-mobile-map-labels"><text x="244" y="128">{copy.markets.US.short}</text><text x="571" y="92">{copy.markets.EU.short}</text><text x="873.4" y="181">{copy.markets.VN.short}</text></g>
        </svg>
        <div className="connection-markets" role="group" aria-label={copy.chooseMarket}>
          {markets.map(value => <button type="button" key={value} className={`connection-market connection-market-${value}`} onClick={() => setMarket(value)} aria-pressed={market === value} style={{ '--point-x': `${points[value][0] / 11}%`, '--point-y': `${points[value][1] / 4.6}%` } as CSSProperties}>
            <span className="connection-market-code" aria-hidden="true">{value}</span>
            <span className="connection-market-copy"><strong>{copy.markets[value].short}</strong><span>{copy.markets[value].description}</span></span>
            <span className="connection-market-dot" aria-hidden="true"><OverviewIcon name="check" size={12} /></span>
          </button>)}
        </div>
      </div>

      <div className="connection-map-bottom"><div className="connection-source">
        <div className="connection-product-photo"><img src="/images/connection/vietnam-terraces.jpg" width="1100" height="734" alt={copy.sourcePhotoDescription} decoding="async" /><span>{copy.photoLabel}</span></div>
        <div className="connection-source-content"><span className="connection-source-label"><OverviewIcon name="sprout" size={13} />{copy.source}</span><strong>{copy.sourceTitle}</strong><p>{copy.sourceDetail}</p></div>
      </div>
      <div className="connection-map-note"><span /><p>{copy.illustration}</p></div></div>
    </div>

    <aside className="connection-market-panel" aria-labelledby={marketTitleId}>
      <div className="connection-market-summary"><p className="connection-panel-eyebrow">{copy.marketEyebrow}</p>
        <div className="connection-panel-title"><span className="connection-panel-code" aria-hidden="true">{market}</span><h3 id={marketTitleId}>{copy.markets[market].short}</h3></div>
        <span className="connection-market-type">{copy.markets[market].description}</span><p className="connection-panel-intro">{copy.marketIntro}</p>
      </div>
      <div className="connection-product-links"><h4>{copy.productGroups}</h4>
        {(['rice', 'coffee', 'cashew'] as const).map(product => <Link key={product} className="connection-product-link" to={`/suppliers?${new URLSearchParams({ category: product, market })}`} aria-label={`${copy.explore}: ${copy.products[product]} · ${copy.markets[market].name}`}>
          <img src={`/images/connection/${product}.jpg`} width="96" height="96" alt="" loading="lazy" decoding="async" /><span>{copy.products[product]}</span><OverviewIcon name="chevron" size={16} />
        </Link>)}
      </div>
      <div className="connection-panel-actions"><p className="connection-selection" aria-live="polite" aria-label={copy.selected}><span>{copy.sourceTitle}</span><OverviewIcon name="arrow" size={14} /><span>{copy.markets[market].short}</span></p>
        <Link className="connection-explore-link" to={destination}>{copy.explore}<OverviewIcon name="arrow" size={18} /></Link><p className="connection-hint">{copy.guestHint}</p>
      </div>
    </aside>
    <p className="sr-only">{copy.illustration}</p>
  </section>
}
