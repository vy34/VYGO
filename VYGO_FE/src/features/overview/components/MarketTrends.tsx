import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import OverviewIcon, { type OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import { productName, type Product } from '../../catalog/api/catalogApi'
import { ProductPhoto } from '../../catalog/components/ProductCard'
import { catalogMessages, catalogUnit } from '../../catalog/i18n/catalogMessages'
import { tagName } from '../../suppliers/api/suppliersApi'
import type { CategoryTrend, NextTrend, TrendingProduct } from '../api/marketTrendsApi'
import {
  trendMessages,
  type ProductTab,
  type Confidence,
  type ReasonFacts,
  type SupplyBalance,
  type TrendAudience,
} from '../i18n/trendMessages'
import type { MarketTrendsState } from '../model/useMarketTrends'
import '../../catalog/styles/catalog.css'
import '../styles/MarketTrends.css'

type Locale = 'vi' | 'en'
type Copy = (typeof trendMessages)['vi']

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
    return <span className="trend-growth trend-growth--up">{copy.newSignal}</span>
  }
  const direction = growth > 0 ? 'up' : growth < 0 ? 'down' : 'flat'
  const value = new Intl.NumberFormat(locale, { maximumFractionDigits: 0, signDisplay: 'exceptZero' }).format(growth)
  return (
    <span className={`trend-growth trend-growth--${direction}`}>
      {direction !== 'flat' && <OverviewIcon name={direction} size={12} />}
      {value}%
    </span>
  )
}

/** Labels for a monthly series ending in the UTC month of `end`. */
function monthLabels(count: number, end: string, locale: Locale) {
  const last = new Date(end)
  const format = new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' })
  return Array.from({ length: count }, (_, index) =>
    format.format(new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() - (count - 1 - index), 1))),
  )
}

function Sparkline({
  values,
  end,
  locale,
  falling = false,
}: {
  values: number[]
  end: string
  locale: Locale
  falling?: boolean
}) {
  const copy = trendMessages[locale]
  const labels = monthLabels(values.length, end, locale)
  const width = 112
  const height = 34
  const pad = 4
  const max = Math.max(1, ...values)
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0
  const points = values.map((value, index) => [pad + index * step, height - pad - (value / max) * (height - pad * 2)])
  const line = points.map((point) => point.join(',')).join(' ')
  const last = points[points.length - 1]
  return (
    <svg
      className={`trend-sparkline${falling ? ' trend-sparkline--down' : ''}`}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={copy.monthlyLabel(values.map((value, index) => `${labels[index]}: ${value}`).join(', '))}
    >
      {points.length > 1 && (
        <polygon
          className="trend-sparkline-area"
          points={`${pad},${height - pad} ${line} ${width - pad},${height - pad}`}
        />
      )}
      <polyline points={line} />
      {last && <circle className="trend-sparkline-last" cx={last[0]} cy={last[1]} r={3} />}
      {points.map(([x, y], index) => (
        <g key={index} className="trend-sparkline-hit">
          <title>{copy.month(labels[index], values[index])}</title>
          <rect x={x - step / 2} y={0} width={Math.max(step, 8)} height={height} />
          <circle cx={x} cy={y} r={3} />
        </g>
      ))}
    </svg>
  )
}

type TrendEntry = TrendingProduct | { product: Product; signal: 'new' }

const productTabs: ProductTab[] = ['trending', 'gainers', 'orders', 'rfqs', 'new']
const previewCount = 10

function filterProducts(products: TrendingProduct[], newListings: Product[], tab: ProductTab): TrendEntry[] {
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
    case 'new':
      return newListings.map((product) => ({ product, signal: 'new' }))
    default:
      return products
  }
}

function Ticker({
  icon,
  label,
  value,
  previous,
  note,
  number,
  locale,
}: {
  icon: OverviewIconName
  label: string
  value: number
  previous?: number
  note?: string
  number: Intl.NumberFormat
  locale: Locale
}) {
  const copy = trendMessages[locale]
  const growth = previous ? ((value - previous) * 100) / previous : null
  const showGrowth = previous !== undefined && (previous > 0 || value > 0)
  return (
    <div className="trend-ticker-item">
      <dt>
        <OverviewIcon name={icon} size={15} />
        {label}
      </dt>
      <dd>
        <strong>{number.format(value)}</strong>
        {showGrowth && <GrowthBadge growth={growth} active={value > 0} locale={locale} />}
        {(note || (showGrowth && growth !== null)) && <small>{note ?? copy.versus}</small>}
      </dd>
    </div>
  )
}

function ProductBoard({
  rows,
  tab,
  windowDays,
  generatedAt,
  number,
  locale,
  audience,
  sellTo,
}: {
  rows: TrendEntry[]
  tab: ProductTab
  windowDays: number
  generatedAt: string
  number: Intl.NumberFormat
  locale: Locale
  audience: TrendAudience
  sellTo: string
}) {
  const copy = trendMessages[locale]
  const [expanded, setExpanded] = useState(false)
  const showActivity = tab !== 'new'
  const listed = new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })
  const visible = expanded ? rows : rows.slice(0, previewCount)
  const hidden = rows.length - previewCount

  if (rows.length === 0) return <p className="trend-empty">{copy.emptyTab}</p>

  return (
    <>
      <table className={`trend-table${showActivity ? '' : ' trend-table--new'}`}>
        <caption className="trend-sr-only">{copy.tabs[tab]}</caption>
        <thead>
          <tr>
            <th scope="col" className="trend-col-rank">
              {copy.columns.rank}
            </th>
            <th scope="col" className="trend-col-product">
              {copy.columns.product}
            </th>
            <th scope="col" className="trend-col-price">
              {copy.columns.price}
            </th>
            {showActivity ? (
              <>
                <th scope="col" className="trend-col-num">
                  {copy.columns.orders}
                </th>
                <th scope="col" className="trend-col-num">
                  {copy.columns.rfqs}
                </th>
                <th scope="col" className="trend-col-growth">
                  {copy.columns.growth}
                </th>
                <th scope="col" className="trend-col-spark">
                  {copy.columns.trend}
                </th>
              </>
            ) : (
              <th scope="col" className="trend-col-num">
                {copy.columns.listed}
              </th>
            )}
            <th scope="col" className="trend-col-action">
              <span className="trend-sr-only">{copy.columns.action}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {visible.map((item, index) => {
            const { product } = item
            const active = item.signal === 'activity'
            const position = index + 1
            return (
              <tr key={product.id}>
                <td className="trend-col-rank">
                  <span className="trend-rank" data-top={(active && position <= 3) || undefined}>
                    {number.format(position)}
                  </span>
                </td>
                <th scope="row" className="trend-col-product">
                  <Link className="trend-product" to={productPath(product)}>
                    <span className="trend-thumb" aria-hidden="true">
                      <ProductPhoto product={product} />
                    </span>
                    <span className="trend-product-text">
                      <span className="trend-product-name">{productName(product, locale)}</span>
                      <small>
                        {tagName(product.category, locale)}
                        {product.seller.province ? ` · ${product.seller.province}` : ''}
                      </small>
                    </span>
                  </Link>
                </th>
                <td className="trend-col-price" data-label={copy.shortColumns.price}>
                  <strong>{priceOf(product, locale, copy)}</strong>
                  {product.referencePrice !== null && <small>/ {unitOf(product, locale)}</small>}
                </td>
                {showActivity ? (
                  <>
                    <td className="trend-col-num" data-label={copy.shortColumns.orders}>
                      {active ? number.format(item.orders) : '—'}
                    </td>
                    <td className="trend-col-num" data-label={copy.shortColumns.rfqs}>
                      {active ? number.format(item.rfqs) : '—'}
                    </td>
                    <td className="trend-col-growth">
                      {active ? (
                        <GrowthBadge growth={item.growthPercent} active={item.currentActivity > 0} locale={locale} />
                      ) : (
                        <span className="trend-growth trend-growth--new">{copy.newListing}</span>
                      )}
                    </td>
                    <td className="trend-col-spark">
                      {active && (item.monthly?.length ?? 0) > 1 && (
                        <Sparkline
                          values={item.monthly}
                          end={generatedAt}
                          locale={locale}
                          falling={(item.growthPercent ?? 0) < 0}
                        />
                      )}
                    </td>
                  </>
                ) : (
                  <td className="trend-col-num" data-label={copy.shortColumns.listed}>
                    <time dateTime={product.createdAt}>{listed.format(new Date(product.createdAt))}</time>
                  </td>
                )}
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
      <footer className="trend-board-foot">
        <span className="trend-board-note">
          {tab === 'trending' ? copy.tableCaption(windowDays) : copy.rows(visible.length, rows.length)}
        </span>
        <div className="trend-board-actions">
          {hidden > 0 && (
            <button
              type="button"
              className="trend-more"
              aria-expanded={expanded}
              aria-controls="trend-board-body"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? copy.showLess : copy.showMore(hidden)}
              <OverviewIcon name="down" size={15} />
            </button>
          )}
          <Link className="trend-catalog-link" to="/products">
            {copy.viewAll}
            <OverviewIcon name="arrow" size={15} />
          </Link>
        </div>
      </footer>
    </>
  )
}

function CategoryComparison({
  categories,
  windowDays,
  locale,
  audience,
  sellTo,
}: {
  categories: CategoryTrend[]
  windowDays: number
  locale: Locale
  audience: TrendAudience
  sellTo: string
}) {
  const copy = trendMessages[locale]
  const number = new Intl.NumberFormat(locale)
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 0, signDisplay: 'exceptZero' })
  const sorted = [...categories].sort(
    (a, b) => b.currentDemand - a.currentDemand || (b.listings ?? 0) - (a.listings ?? 0),
  )
  const highest = Math.max(1, ...categories.map((item) => Math.max(item.currentDemand, item.listings ?? 0)))
  const targetStep = highest / 4
  const magnitude = 10 ** Math.floor(Math.log10(targetStep))
  const roundedStep = [1, 2, 2.5, 5].find((step) => step * magnitude >= targetStep) ?? 10
  const tickStep = Math.max(1, roundedStep * magnitude)
  const tickCount = Math.ceil(highest / tickStep)
  const max = tickCount * tickStep
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => index * tickStep)
  const demandPoints = sorted.map((item, index) => `${index + 0.5},${100 - (item.currentDemand / max) * 100}`).join(' ')

  return (
    <section className="trend-category-panel" aria-labelledby="trend-categories-title">
      <header className="trend-panel-head trend-category-head">
        <div>
          <h2 id="trend-categories-title">{copy.categoriesTitle}</h2>
          {audience === 'seller' && <p>{copy.sellerCategoriesCaption}</p>}
        </div>
        {categories.length > 0 && (
          <ul className="trend-category-legend" role="list">
            <li className="trend-category-supply">{copy.categoryChart.supply}</li>
            <li className="trend-category-demand">{copy.categoryChart.demand(windowDays)}</li>
          </ul>
        )}
      </header>
      {categories.length > 0 ? (
        <div className="trend-category-scroll" role="region" aria-labelledby="trend-categories-title" tabIndex={0}>
          <div
            className="trend-category-chart"
            style={
              {
                '--trend-category-count': sorted.length,
                '--trend-axis-width': `${number.format(max).length}ch`,
              } as CSSProperties
            }
          >
            <div className="trend-category-plot">
              <div className="trend-category-grid" aria-hidden="true">
                {ticks.map((tick) => (
                  <span
                    className="trend-category-tick"
                    key={tick}
                    data-zero={tick === 0 || undefined}
                    style={{ bottom: `${(tick / max) * 100}%` }}
                  >
                    <span>{number.format(tick)}</span>
                  </span>
                ))}
              </div>
              <svg
                className="trend-category-line"
                viewBox={`0 0 ${sorted.length} 100`}
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <polyline points={demandPoints} />
              </svg>
              <ul className="trend-category-list" role="list">
                {sorted.map((item, index) => {
                  const name = tagName(item.category, locale)
                  const balance = balanceOf(item)
                  const supply = item.listings ?? 0
                  const demand = item.currentDemand
                  const supplyLabel = copy.categoryChart.listed(number.format(supply))
                  const demandLabel = copy.categoryChart.demandCount(number.format(demand))
                  const growth =
                    item.growthPercent === null
                      ? copy.newSignal
                      : item.growthPercent === 0
                        ? copy.outlook.steady
                        : `${percent.format(item.growthPercent)}%`
                  const tipId = `trend-category-tip-${index}`

                  return (
                    <li key={item.category.code}>
                      <Link
                        className="trend-category-link"
                        to={
                          audience === 'buyer' ? `/products?category=${encodeURIComponent(item.category.code)}` : sellTo
                        }
                        aria-label={`${name}, ${supplyLabel}, ${demandLabel}`}
                        aria-describedby={tipId}
                      >
                        <span
                          className="trend-category-slot"
                          aria-hidden="true"
                          style={
                            {
                              '--trend-supply-height': `${(supply / max) * 100}%`,
                              '--trend-demand-height': `${(demand / max) * 100}%`,
                            } as CSSProperties
                          }
                        >
                          <span className="trend-category-column" />
                          <span className="trend-category-point" />
                        </span>
                        <span className="trend-category-label">
                          <span>{name}</span>
                          {balance === 'scarce' && (
                            <span className="trend-category-scarce">{copy.categoryChart.scarce}</span>
                          )}
                        </span>
                        <span className="trend-category-tip" id={tipId} role="tooltip">
                          <strong aria-hidden="true">{name}</strong>
                          <span className="trend-category-tip-values" aria-hidden="true">
                            <span className="trend-category-supply">{supplyLabel}</span>
                            <span className="trend-category-demand">{demandLabel}</span>
                          </span>
                          <span>{copy.balance[audience][balance]}</span>
                          <span>{copy.categoryChart.growth(growth)}</span>
                          {item.upcomingNeeds > 0 && (
                            <span>{copy.categoryChart.upcoming(number.format(item.upcomingNeeds))}</span>
                          )}
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          </div>
        </div>
      ) : (
        <p className="trend-empty">{copy.noCategories}</p>
      )}
    </section>
  )
}

/**
 * Monthly demand as bars: completed months solid, the current month as what has come in inside its estimate, and the
 * forecast months as outlined bars.
 */
function DemandBars({ item, end, locale }: { item: NextTrend; end: string; locale: Locale }) {
  const copy = trendMessages[locale]
  const completed = item.monthly.slice(0, -1)
  const sofar = item.monthly[item.monthly.length - 1] ?? 0
  const labels = [
    ...monthLabels(item.monthly.length, end, locale),
    ...item.forecast.map((month) => monthLabels(1, `${month.month}-01T00:00:00Z`, locale)[0]),
  ]
  const bars = [
    ...completed.map((value) => ({ kind: 'actual' as const, value })),
    { kind: 'current' as const, value: item.currentMonthEstimate },
    ...item.forecast.map((month) => ({ kind: 'forecast' as const, value: month.expected })),
  ]
  const width = 120
  const height = 36
  const gap = 3
  const barWidth = (width - gap * (bars.length - 1)) / bars.length
  const max = Math.max(1, ...bars.map((bar) => bar.value))
  const h = (value: number) => Math.max(value > 0 ? 2 : 0, (value / max) * (height - 2))
  return (
    <svg
      className="trend-bars"
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={copy.next.chartLabel(tagName(item.category, locale))}
    >
      {bars.map((bar, index) => {
        const x = index * (barWidth + gap)
        const forecast = item.forecast[index - completed.length - 1]
        return (
          <g key={index} className={`trend-bar-${bar.kind}`}>
            <title>
              {bar.kind === 'actual'
                ? copy.next.point.actual(labels[index], bar.value)
                : bar.kind === 'current'
                  ? copy.next.point.estimate(labels[index], bar.value, sofar)
                  : copy.next.point.forecast(labels[index], bar.value, forecast.low, forecast.high)}
            </title>
            <rect x={x} y={height - h(bar.value)} width={barWidth} height={h(bar.value)} rx={1.5} />
            {bar.kind === 'current' && (
              <rect
                className="trend-bar-sofar"
                x={x}
                y={height - h(Math.min(sofar, bar.value))}
                width={barWidth}
                height={h(Math.min(sofar, bar.value))}
                rx={1.5}
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** How tight the forecast range is around the expected value. */
function confidenceOf(item: NextTrend): Confidence {
  const spread =
    item.forecast.reduce((sum, month) => sum + (month.high - month.low) / Math.max(1, 2 * month.expected), 0) /
    Math.max(1, item.forecast.length)
  return spread <= 0.35 ? 'high' : spread <= 0.7 ? 'medium' : 'low'
}

function NextTrends({
  items,
  windowDays,
  generatedAt,
  locale,
  audience,
  sellTo,
}: {
  items: NextTrend[]
  windowDays: number
  generatedAt: string
  locale: Locale
  audience: TrendAudience
  sellTo: string
}) {
  const copy = trendMessages[locale]
  const number = new Intl.NumberFormat(locale)
  const percent = new Intl.NumberFormat(locale, { maximumFractionDigits: 0, signDisplay: 'exceptZero' })
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return (
    <section className="trend-panel trend-next" aria-labelledby="trend-next-title">
      <header className="trend-panel-head">
        <h2 id="trend-next-title">{copy.next.title}</h2>
        {audience === 'buyer' && <p>{copy.next.buyerCaption}</p>}
      </header>
      {items.length > 0 ? (
        <table className="trend-next-table">
          <caption className="trend-sr-only">{copy.next.title}</caption>
          <thead>
            <tr>
              <th scope="col" className="trend-next-rank">
                #
              </th>
              <th scope="col">{copy.next.columns.category}</th>
              <th scope="col">{copy.next.columns.trend}</th>
              <th scope="col" className="trend-next-num">
                {copy.next.columns.demand}
              </th>
              <th scope="col" className="trend-next-num">
                {copy.next.columns.quarter}
              </th>
              <th scope="col">{copy.next.columns.competition}</th>
              <th scope="col">{copy.next.columns.outlook}</th>
              <th scope="col">
                <span className="trend-sr-only">{copy.next.columns.action}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const facts: ReasonFacts = {
                upcoming: number.format(item.upcomingNeeds),
                nextOn: item.nextNeededOn ? day.format(new Date(`${item.nextNeededOn}T00:00:00Z`)) : null,
                waiting: number.format(item.openRequests + item.upcomingNeeds),
                listings: number.format(item.listings),
                growth: item.growthPercent === null ? null : percent.format(item.growthPercent),
                current: number.format(item.currentDemand),
                previous: number.format(item.previousDemand),
                days: windowDays,
              }
              const name = tagName(item.category, locale)
              const insight =
                item.competition === 'low' && item.reasons.includes('demand-gap')
                  ? copy.next.opportunity
                  : item.reasons[0]
                    ? copy.next.reasons[item.reasons[0]](facts)
                    : null
              const confidence = confidenceOf(item)
              return (
                <tr key={item.category.code}>
                  <td className="trend-next-rank">
                    <span className="trend-rank" data-top={item.rank <= 3 || undefined}>
                      {number.format(item.rank)}
                    </span>
                  </td>
                  <th scope="row" className="trend-next-name">
                    <strong>{name}</strong>
                    {insight && <small>{insight}</small>}
                  </th>
                  <td className="trend-next-trend" data-label={copy.next.columns.trend}>
                    <span className={`trend-stage trend-stage--${item.stage}`}>{copy.next.stage[item.stage]}</span>
                    <DemandBars item={item} end={generatedAt} locale={locale} />
                  </td>
                  <td className="trend-next-num" data-label={copy.next.columns.demand}>
                    <strong>{copy.next.demand(number.format(item.currentDemand))}</strong>
                    <GrowthBadge growth={item.growthPercent} active={item.currentDemand > 0} locale={locale} />
                  </td>
                  <td className="trend-next-num" data-label={copy.next.columns.quarter}>
                    <GrowthBadge
                      growth={item.quarterGrowthPercent}
                      active={item.currentMonthEstimate > 0}
                      locale={locale}
                    />
                  </td>
                  <td className="trend-next-competition" data-label={copy.next.columns.competition}>
                    <span className={`trend-competition trend-competition--${item.competition}`}>
                      {copy.next.competition[item.competition]}
                    </span>
                    <small>{copy.next.sellers(number.format(item.sellers), number.format(item.listings))}</small>
                  </td>
                  <td className="trend-next-outlook" data-label={copy.next.columns.outlook}>
                    {item.forecastGrowthPercent === null ? (
                      <span className="trend-growth trend-growth--up">{copy.newSignal}</span>
                    ) : (
                      <GrowthBadge growth={item.forecastGrowthPercent} active locale={locale} />
                    )}
                    <small className="trend-next-confidence" data-level={confidence}>
                      {copy.next.confidence[confidence]}
                    </small>
                  </td>
                  <td className="trend-next-action">
                    <Link
                      className="trend-action"
                      to={
                        audience === 'buyer' ? `/products?category=${encodeURIComponent(item.category.code)}` : sellTo
                      }
                      aria-label={`${copy.next.actions[audience]}: ${name}`}
                    >
                      {copy.next.actions[audience]}
                    </Link>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      ) : (
        <p className="trend-empty">{copy.next.empty}</p>
      )}
      <div className="trend-next-foot">
        <ul className="trend-next-legend" role="list">
          <li className="trend-next-legend--actual">{copy.next.legend.actual}</li>
          <li className="trend-next-legend--current">{copy.next.legend.current}</li>
          <li className="trend-next-legend--forecast">{copy.next.legend.forecast}</li>
        </ul>
      </div>
    </section>
  )
}

export default function MarketTrendsSection({ state }: { state: MarketTrendsState }) {
  const { locale } = useLocale()
  const { user } = useAuth()
  const copy = trendMessages[locale]
  const isSeller = user?.roles.includes('Seller')
  const [selectedAudience, setSelectedAudience] = useState<TrendAudience>()
  const audience = selectedAudience ?? (isSeller ? 'seller' : 'buyer')
  const [tab, setTab] = useState<ProductTab>('trending')
  const data = state.status === 'ready' ? state.data : null
  const number = new Intl.NumberFormat(locale)
  const updated = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  })
  const sellTo = isSeller ? '/seller/products' : '/register'
  const rows = data ? filterProducts(data.products, data.newListings ?? [], tab) : []

  return (
    <section id="trends" className="market-trends" aria-labelledby="trends-title">
      <header className="trend-masthead">
        <div className="overview-container">
          <h1 id="trends-title" className="trend-sr-only">
            {copy.title}
          </h1>
          {data && (
            <div className="trend-masthead-top">
              <div className="trend-masthead-meta">
                <span className="trend-live" aria-hidden="true" />
                <span className="trend-window">{copy.window(data.windowDays)}</span>
                <time dateTime={data.generatedAt}>{copy.updated(updated.format(new Date(data.generatedAt)))}</time>
              </div>
            </div>
          )}
          {data && (
            <dl className="trend-ticker">
              <Ticker
                icon="briefcase"
                label={copy.stats.orders}
                value={data.summary.confirmedOrders}
                previous={data.summary.previousConfirmedOrders}
                number={number}
                locale={locale}
              />
              <Ticker
                icon="request"
                label={copy.stats.rfqs}
                value={data.summary.rfqs}
                previous={data.summary.previousRfqs}
                number={number}
                locale={locale}
              />
              <Ticker
                icon="search"
                label={copy.stats.demand}
                value={data.summary.openSourcingRequests}
                number={number}
                locale={locale}
              />
              <Ticker
                icon="box"
                label={copy.stats.listings}
                value={data.summary.publishedProducts}
                note={copy.stats.suppliers(number.format(data.summary.publishedSuppliers))}
                number={number}
                locale={locale}
              />
            </dl>
          )}
        </div>
      </header>

      <div className="overview-container trend-content">
        {data ? (
          <>
            <section className="trend-board" aria-labelledby="trend-board-title">
              <header className="trend-board-bar">
                <h2 id="trend-board-title" className="trend-sr-only">
                  {copy.tableTitle}
                </h2>
                <div className="trend-tabs" role="group" aria-label={copy.productFilters}>
                  {productTabs.map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={tab === value}
                      aria-controls="trend-board-body"
                      onClick={() => setTab(value)}
                    >
                      {copy.tabs[value]}
                    </button>
                  ))}
                </div>
                <div className="trend-audience" role="group" aria-label={copy.audienceLabel}>
                  {(['buyer', 'seller'] as const).map((value) => (
                    <button
                      type="button"
                      key={value}
                      aria-pressed={audience === value}
                      onClick={() => setSelectedAudience(value)}
                    >
                      {copy.audiences[value]}
                    </button>
                  ))}
                </div>
              </header>
              <div className="trend-board-body" id="trend-board-body">
                <ProductBoard
                  key={tab}
                  rows={rows}
                  tab={tab}
                  windowDays={data.windowDays}
                  generatedAt={data.generatedAt}
                  number={number}
                  locale={locale}
                  audience={audience}
                  sellTo={sellTo}
                />
              </div>
            </section>

            <NextTrends
              items={data.nextTrends ?? []}
              windowDays={data.windowDays}
              generatedAt={data.generatedAt}
              locale={locale}
              audience={audience}
              sellTo={sellTo}
            />

            <div className="trend-insights" id="market-analysis">
              <CategoryComparison
                categories={data.categories}
                windowDays={data.windowDays}
                locale={locale}
                audience={audience}
                sellTo={sellTo}
              />
            </div>
          </>
        ) : (
          <div className="trend-fallback" aria-busy={state.status === 'loading'}>
            <p role="status">{state.status === 'loading' ? copy.loading : copy.unavailable}</p>
            {state.status === 'failed' && (
              <Link className="trend-catalog-link" to="/products">
                {copy.viewAll}
                <OverviewIcon name="arrow" size={15} />
              </Link>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
