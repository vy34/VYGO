import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import type { Locale } from '../../../shared/i18n/messages'
import { tagName } from '../../suppliers/api/suppliersApi'
import type { CategoryTrend } from '../api/marketTrendsApi'
import { trendMessages, type TrendAudience } from '../i18n/trendMessages'
import { balanceOf } from '../model/marketTrendView'

export default function TrendCategoryComparison({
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
