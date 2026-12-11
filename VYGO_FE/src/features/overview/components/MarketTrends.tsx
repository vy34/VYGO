import { useState } from 'react'
import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import TrendProductBoard from './TrendProductBoard'
import TrendCategoryComparison from './TrendCategoryComparison'
import TrendNextTable from './TrendNextTable'
import TrendTicker from './TrendTicker'
import { trendMessages, type ProductTab, type TrendAudience } from '../i18n/trendMessages'
import { filterProducts, productTabs } from '../model/marketTrendView'
import type { MarketTrendsState } from '../model/useMarketTrends'
import '../../catalog/styles/catalog.css'
import '../styles/MarketTrends.css'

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
              <TrendTicker
                icon="briefcase"
                label={copy.stats.orders}
                value={data.summary.confirmedOrders}
                previous={data.summary.previousConfirmedOrders}
                number={number}
                locale={locale}
              />
              <TrendTicker
                icon="request"
                label={copy.stats.rfqs}
                value={data.summary.rfqs}
                previous={data.summary.previousRfqs}
                number={number}
                locale={locale}
              />
              <TrendTicker
                icon="search"
                label={copy.stats.demand}
                value={data.summary.openSourcingRequests}
                number={number}
                locale={locale}
              />
              <TrendTicker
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
                <TrendProductBoard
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

            <TrendNextTable
              items={data.nextTrends ?? []}
              windowDays={data.windowDays}
              generatedAt={data.generatedAt}
              locale={locale}
              audience={audience}
              sellTo={sellTo}
            />

            <div className="trend-insights" id="market-analysis">
              <TrendCategoryComparison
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
