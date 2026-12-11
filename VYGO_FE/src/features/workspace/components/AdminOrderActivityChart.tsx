import type { CSSProperties } from 'react'
import type { MarketplaceOrder as Order } from '../../trade/api/marketplaceApi'
import { activityPoints } from '../model/adminOverview'

const activityColors = ['#2c805b', '#d6a328']

type Props = {
  orders: Order[] | null
  date: Date
  days: number
  onDays: (days: number) => void
  attempt: number
  loading: boolean
  locale: string
  vi: boolean
  number: (n: number | undefined) => string
  unavailable: string
}

/** Daily new vs completed orders over the last 7 or 30 days, with an accessible data table. */
export default function AdminOrderActivityChart({
  orders,
  date,
  days,
  onDays,
  attempt,
  loading,
  locale,
  vi,
  number,
  unavailable,
}: Props) {
  const today = new Date(date)
  today.setHours(0, 0, 0, 0)
  const points = activityPoints(orders, today, days)
  const max = Math.max(4, ...points.flatMap((point) => [point.created, point.completed]))
  const ceiling = Math.ceil(max / 4) * 4
  const createdTotal = points.reduce((sum, point) => sum + point.created, 0)
  const completedTotal = points.reduce((sum, point) => sum + point.completed, 0)
  return (
    <section className="ad-panel ad-activity" aria-labelledby="ad-activity-title" aria-busy={loading}>
      <header className="ad-panel-heading">
        <div>
          <span className="ad-section-index">02 / {vi ? 'NHỊP GIAO DỊCH' : 'ACTIVITY'}</span>
          <h2 id="ad-activity-title">{vi ? 'Hoạt động giao dịch' : 'Order activity'}</h2>
          <p>
            {vi ? 'So sánh số đơn mới và giao dịch hoàn thành mỗi ngày' : 'Compare new and completed trades each day'}
          </p>
        </div>
        <select
          aria-label={vi ? 'Khoảng thời gian biểu đồ' : 'Chart date range'}
          value={days}
          onChange={(event) => onDays(Number(event.target.value))}
        >
          <option value={7}>{vi ? '7 ngày qua' : 'Last 7 days'}</option>
          <option value={30}>{vi ? '30 ngày qua' : 'Last 30 days'}</option>
        </select>
      </header>
      <div className="ad-chart-summary">
        <strong>
          {orders ? number(createdTotal) : '—'} <small>{vi ? 'đơn mới' : 'new orders'}</small>
        </strong>
        <div className="ad-legend">
          <span>
            <i style={{ background: activityColors[0] }} />
            {vi ? 'Đơn mới' : 'New'}
          </span>
          <span>
            <i style={{ background: activityColors[1] }} />
            {vi ? 'Giao dịch hoàn thành' : 'Trade completed'}
          </span>
        </div>
      </div>
      {orders ? (
        <>
          <div
            key={`${days}-${attempt}`}
            className="ad-bar-chart"
            role="group"
            aria-label={`${vi ? 'Trong' : 'In'} ${days} ${vi ? 'ngày: ' : 'days: '}${createdTotal} ${vi ? 'đơn mới, ' : 'new orders, '}${completedTotal} ${vi ? 'giao dịch hoàn thành. Chi tiết theo ngày ở bảng bên dưới.' : 'completed trades. Daily details in the table below.'}`}
          >
            <div className="ad-y-axis">
              {[ceiling, ceiling * 0.75, ceiling * 0.5, ceiling * 0.25, 0].map((n) => (
                <span key={n}>{number(n)}</span>
              ))}
            </div>
            <div className="ad-plot">
              <div className="ad-grid-lines" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((i) => (
                  <span key={i} />
                ))}
              </div>
              <div className="ad-bars">
                {points.map((point, index) => (
                  <div
                    className="ad-day"
                    key={point.date.toISOString()}
                    tabIndex={0}
                    role="group"
                    aria-label={point.date.toLocaleDateString(locale)}
                    aria-describedby={`ad-day-tip-${index}`}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') event.currentTarget.blur()
                    }}
                    style={
                      {
                        '--bar-delay': `${index * (days === 7 ? 45 : 12)}ms`,
                        '--tip-position': `${((index + 0.5) / days) * 100}%`,
                      } as CSSProperties
                    }
                  >
                    <div className="ad-bar-pair">
                      <span style={{ height: `${(point.created / ceiling) * 100}%` }} />
                      <span style={{ height: `${(point.completed / ceiling) * 100}%` }} />
                    </div>
                    <small>
                      {days === 7 || index % 5 === 0 || index === days - 1
                        ? point.date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' })
                        : ''}
                    </small>
                    <div className="ad-chart-tooltip" id={`ad-day-tip-${index}`} role="tooltip">
                      <strong>
                        {point.date.toLocaleDateString(locale, {
                          weekday: 'short',
                          day: '2-digit',
                          month: '2-digit',
                        })}
                      </strong>
                      <span>
                        <i style={{ background: activityColors[0] }} />
                        {vi ? 'Đơn mới' : 'New orders'}
                        <b>{number(point.created)}</b>
                      </span>
                      <span>
                        <i style={{ background: activityColors[1] }} />
                        {vi ? 'Giao dịch hoàn thành' : 'Trade completed'}
                        <b>{number(point.completed)}</b>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          {createdTotal === 0 && completedTotal === 0 && (
            <p className="ad-chart-empty">
              {vi
                ? 'Chưa có đơn mới hoặc giao dịch hoàn thành trong khoảng thời gian này.'
                : 'No new or completed trades in this period.'}
            </p>
          )}
          <p className="ad-chart-insight">
            <span className="ad-insight-mark">↗</span>
            {vi
              ? `${number(createdTotal)} đơn được tạo mới · ${number(completedTotal)} giao dịch hoàn thành trong ${days} ngày qua.`
              : `${number(createdTotal)} new orders · ${number(completedTotal)} completed in the last ${days} days.`}
          </p>
          <details className="ad-chart-details">
            <summary>{vi ? 'Xem số liệu theo ngày' : 'View daily figures'}</summary>
            <table>
              <caption className="sr-only">{vi ? 'Số liệu giao dịch theo ngày' : 'Daily transaction figures'}</caption>
              <thead>
                <tr>
                  <th>{vi ? 'Ngày' : 'Date'}</th>
                  <th>{vi ? 'Đơn mới' : 'New'}</th>
                  <th>{vi ? 'Giao dịch hoàn thành' : 'Trade completed'}</th>
                </tr>
              </thead>
              <tbody>
                {points.map((point) => (
                  <tr key={point.date.toISOString()}>
                    <td>{point.date.toLocaleDateString(locale)}</td>
                    <td>{number(point.created)}</td>
                    <td>{number(point.completed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      ) : (
        <div className="ad-placeholder">{unavailable}</div>
      )}
    </section>
  )
}
