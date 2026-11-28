import { useState, type CSSProperties } from 'react'
import '../styles/admin-revenue-charts.css'

type RevenueOrder = {
  id: string
  sellerId: string
  sellerName: string
  currency: string
  orderAmount: number
  state: string
  createdAt: string
  completedAt: string | null
  workflowStatus?: string | null
}

export default function AdminRevenueCharts({
  orders,
  loading,
  locale,
  date,
}: {
  orders: RevenueOrder[] | null
  loading: boolean
  locale: string
  date: Date
}) {
  const vi = locale === 'vi'
  const [days, setDays] = useState(7)
  const [selectedCurrency, setSelectedCurrency] = useState('VND')
  const currencies = [...new Set((orders ?? []).map((order) => order.currency).filter(Boolean))].sort()
  if (!currencies.length) currencies.push('VND')
  const currency = currencies.includes(selectedCurrency) ? selectedCurrency : currencies[0]
  const money = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: currency === 'VND' ? 0 : 2,
    }).format(value)
  const compact = (value: number) =>
    new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
  const today = new Date(date)
  today.setHours(0, 0, 0, 0)
  const start = new Date(today)
  start.setDate(start.getDate() - days + 1)
  const end = new Date(today)
  end.setDate(end.getDate() + 1)
  const eligible = (orders ?? []).filter(
    (order) =>
      order.currency === currency &&
      (['Accepted', 'Closed'].includes(order.state) || !!order.completedAt || order.workflowStatus === 'Completed') &&
      !['Cancelled', 'Declined'].includes(order.state) &&
      Number.isFinite(order.orderAmount) &&
      new Date(order.createdAt) >= start &&
      new Date(order.createdAt) < end,
  )
  const points = Array.from({ length: days }, (_, index) => {
    const day = new Date(start)
    day.setDate(day.getDate() + index)
    const next = new Date(day)
    next.setDate(next.getDate() + 1)
    const items = eligible.filter((order) => new Date(order.createdAt) >= day && new Date(order.createdAt) < next)
    return { date: day, count: items.length, value: items.reduce((sum, order) => sum + order.orderAmount, 0) }
  })
  const total = points.reduce((sum, point) => sum + point.value, 0)
  const highest = Math.max(1, ...points.map((point) => point.value))
  const magnitude = 10 ** Math.floor(Math.log10(highest))
  const ceiling = Math.ceil(highest / magnitude) * magnitude
  const peakIndex = points.reduce((best, point, index) => (point.value > points[best].value ? index : best), 0)
  const sellers = new Map<string, { name: string; value: number; count: number }>()
  eligible.forEach((order) => {
    const previous = sellers.get(order.sellerId)
    sellers.set(order.sellerId, {
      name: order.sellerName,
      value: (previous?.value ?? 0) + order.orderAmount,
      count: (previous?.count ?? 0) + 1,
    })
  })
  const ranked = [...sellers.entries()].sort((a, b) => b[1].value - a[1].value).slice(0, 5)
  const unavailable = loading
    ? vi
      ? 'Đang tải dữ liệu…'
      : 'Loading data…'
    : vi
      ? 'Chưa tải được dữ liệu.'
      : 'Data could not be loaded.'
  const animationKey = `${days}-${currency}-${date.toISOString()}`

  return (
    <div className="ad-charts ad-financial-charts">
      <section className="ad-panel ad-revenue" aria-labelledby="ad-revenue-title" aria-busy={loading}>
        <header className="ad-panel-heading">
          <div>
            <span className="ad-section-index">04 / {vi ? 'GIÁ TRỊ' : 'VALUE'}</span>
            <h2 id="ad-revenue-title">{vi ? 'Giá trị giao dịch' : 'Transaction value'}</h2>
            <p>{vi ? 'Giá trị đơn đã chốt, theo ngày tạo đơn' : 'Committed order value, by order creation date'}</p>
          </div>
          <div className="ad-financial-filters">
            <select
              value={currency}
              aria-label={vi ? 'Loại tiền thống kê' : 'Chart currency'}
              onChange={(event) => setSelectedCurrency(event.target.value)}
            >
              {currencies.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
            <select
              value={days}
              aria-label={vi ? 'Khoảng thời gian giá trị giao dịch' : 'Transaction value date range'}
              onChange={(event) => setDays(Number(event.target.value))}
            >
              <option value={7}>{vi ? '7 ngày qua' : 'Last 7 days'}</option>
              <option value={30}>{vi ? '30 ngày qua' : 'Last 30 days'}</option>
            </select>
          </div>
        </header>
        <div className="ad-revenue-summary">
          <div>
            <span>{vi ? 'Tổng giá trị đơn đã chốt' : 'Total committed order value'}</span>
            <strong>{orders ? money(total) : '—'}</strong>
          </div>
          <div>
            <span>{vi ? 'Giá trị trung bình / đơn' : 'Average order value'}</span>
            <strong>{orders ? money(eligible.length ? total / eligible.length : 0) : '—'}</strong>
          </div>
        </div>
        {orders ? (
          <>
            <div
              className="ad-value-chart"
              key={animationKey}
              role="group"
              aria-label={`${vi ? 'Giá trị giao dịch' : 'Transaction value'}: ${money(total)}`}
            >
              <div className="ad-y-axis">
                {[1, 0.75, 0.5, 0.25, 0].map((ratio) => (
                  <span key={ratio}>{compact(ceiling * ratio)}</span>
                ))}
              </div>
              <div className="ad-value-plot">
                <div className="ad-grid-lines" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((index) => (
                    <span key={index} />
                  ))}
                </div>
                <div className="ad-value-lollipops" aria-hidden="true">
                  {points.map((point, index) => (
                    <div key={index} className="ad-value-stem-slot">
                      <div
                        className="ad-value-stem"
                        data-peak={index === peakIndex}
                        data-empty={point.value === 0}
                        style={{
                          height: `${(((point.value / ceiling) * 170) / 180) * 100}%`,
                          animationDelay: `${index * 25}ms`,
                        }}
                      >
                        <i />
                        {index === peakIndex && point.value > 0 && <b>{compact(point.value)}</b>}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="ad-value-days">
                  {points.map((point, index) => (
                    <div
                      className="ad-value-day"
                      key={point.date.toISOString()}
                      tabIndex={0}
                      role="group"
                      aria-label={`${point.date.toLocaleDateString(locale)}: ${money(point.value)}`}
                      aria-describedby={`ad-value-tip-${index}`}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') event.currentTarget.blur()
                      }}
                      style={
                        {
                          '--tip-position': `${((index + 0.5) / days) * 100}%`,
                          '--point-ratio': ((point.value / ceiling) * 170) / 180,
                        } as CSSProperties
                      }
                    >
                      <span className="ad-value-dot" />
                      <small>
                        {days === 7 || index % 5 === 0 || index === days - 1
                          ? point.date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' })
                          : ''}
                      </small>
                      <div className="ad-chart-tooltip ad-value-tooltip" role="tooltip" id={`ad-value-tip-${index}`}>
                        <strong>{point.date.toLocaleDateString(locale)}</strong>
                        <span>
                          {vi ? 'Giá trị' : 'Value'}
                          <b>{money(point.value)}</b>
                        </span>
                        <span>
                          {vi ? 'Số đơn' : 'Orders'}
                          <b>{point.count}</b>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            {eligible.length === 0 && (
              <p className="ad-chart-empty">
                {vi
                  ? 'Chưa có đơn đã chốt trong thời gian và loại tiền đã chọn.'
                  : 'No committed orders for this period and currency.'}
              </p>
            )}
            {eligible.length > 0 && (
              <p className="ad-chart-insight">
                <span className="ad-insight-mark">↗</span>
                {vi
                  ? `Cao nhất ngày ${points[peakIndex].date.toLocaleDateString(locale)}: ${money(points[peakIndex].value)} từ ${points[peakIndex].count} đơn.`
                  : `Peak on ${points[peakIndex].date.toLocaleDateString(locale)}: ${money(points[peakIndex].value)} from ${points[peakIndex].count} orders.`}
              </p>
            )}
            <details className="ad-chart-details">
              <summary>{vi ? 'Xem giá trị theo ngày' : 'View daily values'}</summary>
              <table>
                <caption className="sr-only">{vi ? 'Giá trị giao dịch theo ngày' : 'Daily transaction values'}</caption>
                <thead>
                  <tr>
                    <th>{vi ? 'Ngày' : 'Date'}</th>
                    <th>{vi ? 'Số đơn' : 'Orders'}</th>
                    <th>{currency}</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((point) => (
                    <tr key={point.date.toISOString()}>
                      <td>{point.date.toLocaleDateString(locale)}</td>
                      <td>{point.count}</td>
                      <td>{money(point.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        ) : (
          <div className="ad-placeholder">{unavailable}</div>
        )}
        <p className="ad-value-note">
          {vi
            ? 'Giá trị đơn hàng, chưa phản ánh tiền thực thu hay doanh thu phí sàn. Các loại tiền được thống kê riêng.'
            : 'Order value does not represent collected payments or platform fee revenue. Currencies are reported separately.'}
        </p>
      </section>
      <section className="ad-panel ad-top-sellers" aria-labelledby="ad-sellers-title" aria-busy={loading}>
        <header className="ad-panel-heading">
          <div>
            <span className="ad-section-index">05 / {vi ? 'ĐÓNG GÓP' : 'CONTRIBUTION'}</span>
            <h2 id="ad-sellers-title">{vi ? 'Nhà cung cấp nổi bật' : 'Leading suppliers'}</h2>
            <p>
              {vi
                ? `Đóng góp vào tổng giá trị · ${days} ngày · ${currency}`
                : `Share of total order value · ${days} days · ${currency}`}
            </p>
          </div>
          <span className="ad-rank-label">TOP 5</span>
        </header>
        {orders && ranked.length > 0 && (
          <p className="ad-chart-insight ad-supplier-insight">
            <span className="ad-insight-mark">↗</span>
            {vi
              ? `${ranked[0][1].name} dẫn đầu với ${total > 0 ? Math.round((ranked[0][1].value / total) * 100) : 0}% tổng giá trị trong kỳ.`
              : `${ranked[0][1].name} leads with ${total > 0 ? Math.round((ranked[0][1].value / total) * 100) : 0}% of period value.`}
          </p>
        )}
        {orders ? (
          ranked.length ? (
            <ol className="ad-seller-ranking" key={animationKey}>
              {ranked.map(([id, seller], index) => (
                <li
                  key={id}
                  tabIndex={0}
                  aria-describedby={`ad-seller-tip-${index}`}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') event.currentTarget.blur()
                  }}
                >
                  <div className="ad-seller-label">
                    <span>
                      <em>{String(index + 1).padStart(2, '0')}</em>
                      <strong>{seller.name}</strong>
                    </span>
                    <b>{money(seller.value)}</b>
                  </div>
                  <div className="ad-seller-track">
                    <span
                      style={{
                        width: `${total > 0 ? Math.max(0, (seller.value / total) * 100) : 0}%`,
                        animationDelay: `${index * 80}ms`,
                      }}
                    />
                  </div>
                  <small>
                    {seller.count} {vi ? 'đơn hàng' : 'orders'} ·{' '}
                    {total > 0 ? Math.round((seller.value / total) * 100) : 0}% {vi ? 'tổng giá trị' : 'of total value'}
                  </small>
                  <div className="ad-chart-tooltip ad-seller-tooltip" role="tooltip" id={`ad-seller-tip-${index}`}>
                    <strong>{seller.name}</strong>
                    <span>
                      {vi ? 'Giá trị đơn' : 'Order value'}
                      <b>{money(seller.value)}</b>
                    </span>
                    <span>
                      {vi ? 'Số đơn' : 'Orders'}
                      <b>{seller.count}</b>
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="ad-placeholder">
              {vi ? 'Chưa có nhà cung cấp phát sinh đơn phù hợp.' : 'No suppliers with matching orders yet.'}
            </div>
          )
        ) : (
          <div className="ad-placeholder">{unavailable}</div>
        )}
      </section>
    </div>
  )
}
