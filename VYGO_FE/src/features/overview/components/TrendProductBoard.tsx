import { useState } from 'react'
import { Link } from 'react-router'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { Locale } from '../../../shared/i18n/messages'
import { productName } from '../../catalog/api/catalogApi'
import { ProductPhoto } from '../../catalog/components/ProductCard'
import { tagName } from '../../suppliers/api/suppliersApi'
import { trendMessages, type ProductTab, type TrendAudience } from '../i18n/trendMessages'
import { priceOf, productPath, unitOf, type TrendEntry } from '../model/marketTrendView'
import TrendGrowthBadge from './TrendGrowthBadge'
import TrendSparkline from './TrendSparkline'

const previewCount = 10

export default function TrendProductBoard({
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
                        <TrendGrowthBadge
                          growth={item.growthPercent}
                          active={item.currentActivity > 0}
                          locale={locale}
                        />
                      ) : (
                        <span className="trend-growth trend-growth--new">{copy.newListing}</span>
                      )}
                    </td>
                    <td className="trend-col-spark">
                      {active && (item.monthly?.length ?? 0) > 1 && (
                        <TrendSparkline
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
