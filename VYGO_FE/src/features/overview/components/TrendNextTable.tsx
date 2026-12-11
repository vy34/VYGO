import { Link } from 'react-router'
import type { Locale } from '../../../shared/i18n/messages'
import { tagName } from '../../suppliers/api/suppliersApi'
import type { NextTrend } from '../api/marketTrendsApi'
import { trendMessages, type ReasonFacts, type TrendAudience } from '../i18n/trendMessages'
import { confidenceOf } from '../model/marketTrendView'
import TrendDemandBars from './TrendDemandBars'
import TrendGrowthBadge from './TrendGrowthBadge'

export default function TrendNextTable({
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
                    <TrendDemandBars item={item} end={generatedAt} locale={locale} />
                  </td>
                  <td className="trend-next-num" data-label={copy.next.columns.demand}>
                    <strong>{copy.next.demand(number.format(item.currentDemand))}</strong>
                    <TrendGrowthBadge growth={item.growthPercent} active={item.currentDemand > 0} locale={locale} />
                  </td>
                  <td className="trend-next-num" data-label={copy.next.columns.quarter}>
                    <TrendGrowthBadge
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
                      <TrendGrowthBadge growth={item.forecastGrowthPercent} active locale={locale} />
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
