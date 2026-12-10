import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import OverviewIcon, { type OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import { productName, type Product } from '../../catalog/api/catalogApi'
import { ProductPhoto } from '../../catalog/components/ProductCard'
import { catalogMessages, catalogUnit } from '../../catalog/i18n/catalogMessages'
import { tagName } from '../../suppliers/api/suppliersApi'
import type { CategoryTrend, MarketTrends, TrendingProduct, TrendOutlook } from '../api/marketTrendsApi'
import { trendMessages, type ProductTab, type SupplyBalance, type TrendAudience } from '../i18n/trendMessages'
import type { MarketTrendsState } from '../model/useMarketTrends'
import '../../catalog/styles/catalog.css'
import '../styles/MarketTrends.css'

type Locale = 'vi' | 'en'
type Copy = (typeof trendMessages)['vi']

const hasContent = (data: MarketTrends) => data.products.length > 0 || data.categories.length > 0
const capitalize = (text: string, locale: Locale) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)
const productPath = (product: Product) => `/products/${product.id}`

function unitOf(product: Product, locale: Locale) {
  return catalogUnit(catalogMessages[locale], product.unit)
}

function priceOf(product: Product, locale: Locale, copy: Copy) {
  if (product.referencePrice === null) return copy.contactPrice
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: product.currency,
    maximumFractionDigits: product.currency === 'VND' ? 0 : 2,
  }).format(product.referencePrice)
}

/** Demand (open requests + scheduled needs) against supply (listed products). */
function balanceOf(item: CategoryTrend): SupplyBalance {
  const demand = (item.openRequests ?? 0) + item.upcomingNeeds
  const listings = item.listings ?? 0
  if (demand === 0) return listings === 0 ? 'balanced' : 'plenty'
  if (listings === 0 || demand >= listings) return 'scarce'
  return listings >= demand * 4 ? 'plenty' : 'balanced'
}

function GrowthBadge({ growth, active, locale }: { growth: number | null; active: boolean; locale: Locale }) {
  const copy = trendMessages[locale]
  if (growth === null) {
    if (!active) return null
    return (
      <span className="trend-growth trend-growth--up">
        <OverviewIcon name="up" size={13} />
        {copy.newSignal}
      </span>
    )
  }
  const direction = growth > 0 ? 'up' : growth < 0 ? 'down' : 'flat'
  const value = new Intl.NumberFormat(locale, { maximumFractionDigits: 0, signDisplay: 'exceptZero' }).format(growth)
  return (
    <span className={`trend-growth trend-growth--${direction}`}>
      {direction !== 'flat' && <OverviewIcon name={direction} size={13} />}
      {value}%
    </span>
  )
}

function Sparkline({ values, locale, falling = false }: { values: number[]; locale: Locale; falling?: boolean }) {
  const copy = trendMessages[locale]
  const width = 112
  const height = 32
  const pad = 4
  const max = Math.max(1, ...values)
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0
  const points = values.map((value, index) => [pad + index * step, height - pad - (value / max) * (height - pad * 2)])
  const last = points[points.length - 1]
  return (
    <svg
      className={`trend-sparkline${falling ? ' trend-sparkline--down' : ''}`}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={copy.weeklyLabel(values.join(', '))}
    >
      <line className="trend-sparkline-base" x1={pad} x2={width - pad} y1={height - pad} y2={height - pad} />
      <polyline points={points.map((point) => point.join(',')).join(' ')} />
      {last && <circle className="trend-sparkline-last" cx={last[0]} cy={last[1]} r={3.5} />}
      {points.map(([x, y], index) => (
        <g key={index} className="trend-sparkline-hit">
          <title>{copy.week(values.length - 1 - index, values[index])}</title>
          <rect x={x - step / 2} y={0} width={Math.max(step, 8)} height={height} />
          <circle cx={x} cy={y} r={3} />
        </g>
      ))}
    </svg>
  )
}

/** Live trend board in the hero, in place of the former background video. */
export function HeroTrendBoard({ state }: { state: MarketTrendsState }) {
  const { locale } = useLocale()
  const copy = trendMessages[locale]
  if (state.status === 'failed' || (state.status === 'ready' && state.data.products.length === 0)) return null
  const number = new Intl.NumberFormat(locale)
  const data = state.status === 'ready' ? state.data : null
  return (
    <aside className="hero-trend-board" aria-label={copy.pulse} aria-busy={!data}>
      <div className="hero-trend-head">
        <span className="trend-pulse-label">
          <span className="trend-pulse-dot" aria-hidden="true" />
          {copy.pulse}
        </span>
        {data && <span className="hero-trend-window">{copy.boardWindow(data.windowDays)}</span>}
      </div>
      <ol className="hero-trend-list">
        {data
          ? data.products.slice(0, 5).map((item) => (
              <li key={item.product.id}>
                <span className="hero-trend-rank" aria-hidden="true">
                  {item.rank}
                </span>
                <Link className="hero-trend-photo" to={productPath(item.product)} tabIndex={-1} aria-hidden="true">
                  <ProductPhoto product={item.product} />
                </Link>
                <div className="hero-trend-body">
                  <Link className="hero-trend-name" to={productPath(item.product)}>
                    {productName(item.product, locale)}
                  </Link>
                  <span className="hero-trend-meta">
                    {item.signal === 'new'
                      ? copy.newListing
                      : copy.activity(number.format(item.orders), number.format(item.rfqs))}
                  </span>
                </div>
                {item.signal === 'activity' && (
                  <div className="hero-trend-chart">
                    <GrowthBadge growth={item.growthPercent} active={item.currentActivity > 0} locale={locale} />
                    <Sparkline values={item.weekly} locale={locale} />
                  </div>
                )}
              </li>
            ))
          : Array.from({ length: 5 }, (_, index) => <li key={index} className="hero-trend-skeleton" />)}
      </ol>
      {data && (
        <div className="hero-trend-foot">
          <div>
            <strong>{number.format(data.summary.confirmedOrders)}</strong>
            <span>{copy.stats.orders}</span>
          </div>
          <div>
            <strong>{number.format(data.summary.openSourcingRequests)}</strong>
            <span>{copy.stats.demand}</span>
          </div>
          <a className="hero-trend-more" href="#trends">
            {copy.pulseMore}
            <OverviewIcon name="down" size={14} />
          </a>
        </div>
      )}
    </aside>
  )
}

function Stat({
  label,
  value,
  current,
  previous,
  note,
  locale,
}: {
  label: string
  value: number
  current?: number
  previous?: number
  note?: string
  locale: Locale
}) {
  const copy = trendMessages[locale]
  const growth =
    current === undefined || previous === undefined
      ? undefined
      : previous === 0
        ? null
        : Math.round(((current - previous) * 1000) / previous) / 10
  return (
    <div className="trend-stat">
      <dt>{label}</dt>
      <dd>
        <strong>{new Intl.NumberFormat(locale).format(value)}</strong>
        {growth !== undefined ? (
          <span className="trend-stat-note">
            <GrowthBadge growth={growth} active={(current ?? 0) > 0} locale={locale} />
            {copy.versus}
          </span>
        ) : (
          note && <span className="trend-stat-note">{note}</span>
        )}
      </dd>
    </div>
  )
}

function HighlightCard({
  icon,
  title,
  onMore,
  moreLabel,
  children,
}: {
  icon: OverviewIconName
  title: string
  onMore?: () => void
  moreLabel: string
  children: ReactNode
}) {
  return (
    <section className="trend-highlight">
      <header>
        <h3>
          <span className={`trend-highlight-icon trend-highlight-icon--${icon}`} aria-hidden="true">
            <OverviewIcon name={icon} size={16} />
          </span>
          {title}
        </h3>
        {onMore && (
          <button type="button" onClick={onMore}>
            {moreLabel}
            <OverviewIcon name="chevron" size={14} />
          </button>
        )}
      </header>
      <ol>{children}</ol>
    </section>
  )
}

function HighlightRow({
  index,
  product,
  value,
  locale,
}: {
  index: number
  product: Product
  value: ReactNode
  locale: Locale
}) {
  return (
    <li>
      <span className="trend-highlight-rank">{index}</span>
      <span className="trend-thumb" aria-hidden="true">
        <ProductPhoto product={product} />
      </span>
      <Link className="trend-highlight-name" to={productPath(product)}>
        {productName(product, locale)}
      </Link>
      <span className="trend-highlight-value">{value}</span>
    </li>
  )
}

const tabOrder: ProductTab[] = ['trending', 'gainers', 'orders', 'rfqs']

function sortProducts(products: TrendingProduct[], tab: ProductTab) {
  const active = products.filter((item) => item.signal === 'activity')
  switch (tab) {
    case 'gainers':
      return active
        .filter((item) => item.currentActivity > item.previousActivity)
        .sort(
          (a, b) =>
            (b.growthPercent ?? Infinity) - (a.growthPercent ?? Infinity) || b.currentActivity - a.currentActivity,
        )
    case 'orders':
      return active.filter((item) => item.orders > 0).sort((a, b) => b.orders - a.orders)
    case 'rfqs':
      return active.filter((item) => item.rfqs > 0).sort((a, b) => b.rfqs - a.rfqs)
    default:
      return products
  }
}

const outlookIcon: Record<TrendOutlook, OverviewIconName> = { rising: 'up', steady: 'chevron', cooling: 'down' }

export default function MarketTrendsSection({ state }: { state: MarketTrendsState }) {
  const { locale } = useLocale()
  const { user } = useAuth()
  const copy = trendMessages[locale]
  const [audience, setAudience] = useState<TrendAudience>(user?.roles.includes('Seller') ? 'seller' : 'buyer')
  const [tab, setTab] = useState<ProductTab>('trending')
  if (state.status === 'failed' || (state.status === 'ready' && !hasContent(state.data))) return null
  if (state.status === 'loading')
    return (
      <section id="trends" className="market-trends" aria-busy="true" aria-label={copy.eyebrow}>
        <div className="overview-container">
          <p className="trend-loading">{copy.loading}</p>
        </div>
      </section>
    )

  const { data } = state
  const number = new Intl.NumberFormat(locale)
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 0, signDisplay: 'exceptZero' })
  const monthName = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' })
  const updated = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  })
  const sellTo = user?.roles.includes('Seller') ? '/seller/products' : '/register'
  const { summary } = data
  const rows = sortProducts(data.products, tab)
  const trending = data.products.filter((item) => item.signal === 'activity').slice(0, 3)
  const gainers = sortProducts(data.products, 'gainers').slice(0, 3)
  const newListings = data.newListings ?? []
  const peakNeeds = Math.max(0, ...data.upcoming.map((m) => m.needs))
  const showTab = (next: ProductTab) => {
    setTab(next)
    document.getElementById('trend-table')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  return (
    <section id="trends" className="market-trends" aria-labelledby="trends-title">
      <div className="overview-container">
        <header className="trend-header">
          <div>
            <p className="section-kicker">{copy.eyebrow}</p>
            <h2 id="trends-title" className="overview-heading">
              {copy.titleLead} <em className="overview-heading-accent">{copy.titleAccent}</em>
            </h2>
            <p className="trend-subtitle">
              {copy.subtitle(data.windowDays)}{' '}
              <span className="trend-updated">
                <span className="trend-pulse-dot" aria-hidden="true" />
                {copy.updated(updated.format(new Date(data.generatedAt)))}
              </span>
            </p>
          </div>
          <div className="trend-audience" role="group" aria-label={copy.audienceLabel}>
            {(['buyer', 'seller'] as const).map((value) => (
              <button type="button" key={value} aria-pressed={audience === value} onClick={() => setAudience(value)}>
                {copy.audiences[value]}
              </button>
            ))}
          </div>
        </header>

        <dl className="trend-stats">
          <Stat
            label={copy.stats.orders}
            value={summary.confirmedOrders}
            current={summary.confirmedOrders}
            previous={summary.previousConfirmedOrders}
            locale={locale}
          />
          <Stat
            label={copy.stats.rfqs}
            value={summary.rfqs}
            current={summary.rfqs}
            previous={summary.previousRfqs}
            locale={locale}
          />
          <Stat label={copy.stats.demand} value={summary.openSourcingRequests} locale={locale} />
          <Stat
            label={copy.stats.listings}
            value={summary.publishedProducts}
            note={copy.stats.suppliers(number.format(summary.publishedSuppliers))}
            locale={locale}
          />
        </dl>

        <div className="trend-highlights">
          <HighlightCard
            icon="award"
            title={copy.highlights.trending}
            moreLabel={copy.viewMore}
            onMore={() => showTab('trending')}
          >
            {trending.map((item, index) => (
              <HighlightRow
                key={item.product.id}
                index={index + 1}
                product={item.product}
                locale={locale}
                value={copy.ordersShort(number.format(item.orders))}
              />
            ))}
          </HighlightCard>
          <HighlightCard
            icon="up"
            title={copy.highlights.gainers}
            moreLabel={copy.viewMore}
            onMore={() => showTab('gainers')}
          >
            {gainers.map((item, index) => (
              <HighlightRow
                key={item.product.id}
                index={index + 1}
                product={item.product}
                locale={locale}
                value={<GrowthBadge growth={item.growthPercent} active locale={locale} />}
              />
            ))}
          </HighlightCard>
          {newListings.length > 0 && (
            <HighlightCard icon="sprout" title={copy.highlights.fresh} moreLabel={copy.viewMore}>
              {newListings.map((product, index) => (
                <HighlightRow
                  key={product.id}
                  index={index + 1}
                  product={product}
                  locale={locale}
                  value={priceOf(product, locale, copy)}
                />
              ))}
            </HighlightCard>
          )}
        </div>

        <div className="trend-panel" id="trend-table">
          <div className="trend-panel-head">
            <div>
              <h3>{copy.tableTitle}</h3>
              <p>{copy.tableCaption}</p>
            </div>
            <div className="trend-tabs" role="tablist" aria-label={copy.tableTitle}>
              {tabOrder.map((value) => (
                <button
                  type="button"
                  role="tab"
                  key={value}
                  aria-selected={tab === value}
                  aria-controls="trend-table-body"
                  onClick={() => setTab(value)}
                >
                  {copy.tabs[value]}
                </button>
              ))}
            </div>
          </div>
          <div className="trend-table-scroll" id="trend-table-body" role="tabpanel">
            {rows.length === 0 ? (
              <p className="trend-empty">{copy.emptyTab}</p>
            ) : (
              <table className="trend-table trend-table--products">
                <thead>
                  <tr>
                    <th scope="col" className="trend-col-rank">
                      {copy.columns.rank}
                    </th>
                    <th scope="col">{copy.columns.product}</th>
                    <th scope="col" className="trend-col-num">
                      {copy.columns.price}
                    </th>
                    <th scope="col" className="trend-col-num">
                      {copy.columns.growth}
                    </th>
                    <th scope="col" className="trend-col-num">
                      {copy.columns.orders}
                    </th>
                    <th scope="col" className="trend-col-num trend-col-optional">
                      {copy.columns.rfqs}
                    </th>
                    <th scope="col" className="trend-col-chart trend-col-optional">
                      {copy.columns.trend}
                    </th>
                    <th scope="col" className="trend-col-action">
                      {copy.columns.action}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((item, index) => {
                    const { product } = item
                    const active = item.signal === 'activity'
                    return (
                      <tr key={product.id}>
                        <td className="trend-col-rank">{index + 1}</td>
                        <td className="trend-col-product">
                          <div className="trend-product-cell">
                            <span className="trend-thumb" aria-hidden="true">
                              <ProductPhoto product={product} />
                            </span>
                            <span>
                              <Link to={productPath(product)}>{productName(product, locale)}</Link>
                              <small>
                                {tagName(product.category, locale)}
                                {product.seller.province ? ` · ${product.seller.province}` : ''}
                              </small>
                            </span>
                          </div>
                        </td>
                        <td className="trend-col-num trend-col-price">
                          <strong>{priceOf(product, locale, copy)}</strong>
                          {product.referencePrice !== null && <small>/ {unitOf(product, locale)}</small>}
                        </td>
                        <td className="trend-col-num trend-col-growth">
                          {active ? (
                            <GrowthBadge
                              growth={item.growthPercent}
                              active={item.currentActivity > 0}
                              locale={locale}
                            />
                          ) : (
                            <span className="trend-growth trend-growth--new">{copy.newListing}</span>
                          )}
                        </td>
                        <td className="trend-col-num trend-col-orders">
                          {active ? number.format(item.orders) : '—'}
                          <small className="trend-mobile-label">{copy.columns.orders}</small>
                        </td>
                        <td className="trend-col-num trend-col-optional">{active ? number.format(item.rfqs) : '—'}</td>
                        <td className="trend-col-chart trend-col-optional">
                          {active && (
                            <Sparkline values={item.weekly} locale={locale} falling={(item.growthPercent ?? 0) < 0} />
                          )}
                        </td>
                        <td className="trend-col-action">
                          <Link className="trend-action" to={audience === 'buyer' ? productPath(product) : sellTo}>
                            {copy.actions[audience]}
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
          <Link className="trend-view-all" to="/products">
            {copy.viewAll}
            <OverviewIcon name="arrow" size={16} />
          </Link>
        </div>

        <div className="trend-lower">
          <div className="trend-panel">
            <div className="trend-panel-head">
              <div>
                <h3>{copy.categoriesTitle}</h3>
                <p>{copy.categoriesCaption[audience]}</p>
              </div>
            </div>
            {data.categories.length === 0 ? (
              <p className="trend-empty">{copy.noCategories}</p>
            ) : (
              <div className="trend-table-scroll">
                <table className="trend-table trend-table--categories">
                  <thead>
                    <tr>
                      <th scope="col">{copy.categoryColumns.category}</th>
                      <th scope="col">{copy.categoryColumns.outlook}</th>
                      <th scope="col" className="trend-col-num">
                        {copy.categoryColumns.demand}
                      </th>
                      <th scope="col" className="trend-col-num">
                        {copy.categoryColumns.supply}
                      </th>
                      <th scope="col">{copy.categoryColumns.balance}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.categories.map((item) => {
                      const balance = balanceOf(item)
                      return (
                        <tr key={item.category.code}>
                          <td className="trend-col-name">
                            <Link
                              className="trend-category-link"
                              to={
                                audience === 'buyer'
                                  ? `/products?category=${encodeURIComponent(item.category.code)}`
                                  : sellTo
                              }
                            >
                              {tagName(item.category, locale)}
                            </Link>
                          </td>
                          <td className="trend-col-outlook">
                            <span className={`trend-outlook trend-outlook--${item.outlook}`}>
                              <OverviewIcon name={outlookIcon[item.outlook]} size={13} />
                              {copy.outlook[item.outlook]}
                              {item.growthPercent !== null &&
                                item.growthPercent !== 0 &&
                                ` ${percent.format(item.growthPercent)}%`}
                            </span>
                          </td>
                          <td className="trend-col-num trend-col-demand">
                            <small className="trend-mobile-label">{copy.categoryColumns.demand}</small>
                            {number.format(item.openRequests ?? 0)}
                          </td>
                          <td className="trend-col-num trend-col-supply">
                            <small className="trend-mobile-label">{copy.categoryColumns.supply}</small>
                            {number.format(item.listings ?? 0)}
                          </td>
                          <td className="trend-col-balance">
                            <span className={`trend-balance trend-balance--${balance}`}>
                              {copy.balance[audience][balance]}
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="trend-panel">
            <div className="trend-panel-head">
              <div>
                <h3>{copy.calendarTitle}</h3>
                <p>{copy.calendarCaption[audience]}</p>
              </div>
            </div>
            <ol className="trend-calendar">
              {data.upcoming.map((month) => {
                const isPeak = peakNeeds > 0 && month.needs === peakNeeds
                return (
                  <li key={month.month}>
                    <div className="trend-calendar-head">
                      <span>{capitalize(monthName.format(new Date(`${month.month}-01T00:00:00`)), locale)}</span>
                      {isPeak && <span className="trend-calendar-peak">{copy.peak}</span>}
                      <strong>{month.needs > 0 ? copy.needs(number.format(month.needs)) : copy.noUpcoming}</strong>
                    </div>
                    <div className="trend-bar" aria-hidden="true">
                      <span style={{ width: `${peakNeeds ? (month.needs / peakNeeds) * 100 : 0}%` }} />
                    </div>
                    {month.topCategory && <small>{copy.topCategory(tagName(month.topCategory, locale))}</small>}
                  </li>
                )
              })}
            </ol>
          </div>
        </div>

        <p className="trend-method">
          <OverviewIcon name="info" size={15} />
          {copy.method}
        </p>
      </div>
    </section>
  )
}
