import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import '../styles/admin-commission-revenue.css'

export type RevenueSnapshot = {
  currencies: {
    currency: string
    received: number
    charged: number
    outstanding: number
    sellerCredit: number
    pendingConfirmation: number
  }[]
  receipts: { currency: string; amount: number; createdAt: string }[]
}

export default function AdminCommissionRevenue({
  data,
  loading,
  locale,
  date,
}: {
  data: RevenueSnapshot | null
  loading: boolean
  locale: string
  date: Date
}) {
  const vi = locale === 'vi'
  const [selectedCurrency, setCurrency] = useState('VND')
  const [days, setDays] = useState(7)
  const currencies = [...new Set(['VND', ...(data?.currencies.map((item) => item.currency) ?? [])])].sort()
  const currency = currencies.includes(selectedCurrency) ? selectedCurrency : 'VND'
  const summary = data?.currencies.find((item) => item.currency === currency)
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
  const points = Array.from({ length: days }, (_, index) => {
    const start = new Date(today)
    start.setDate(start.getDate() - days + index + 1)
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    const receipts =
      data?.receipts.filter(
        (item) => item.currency === currency && new Date(item.createdAt) >= start && new Date(item.createdAt) < end,
      ) ?? []
    return { date: start, amount: receipts.reduce((sum, item) => sum + item.amount, 0), count: receipts.length }
  })
  const total = points.reduce((sum, point) => sum + point.amount, 0)
  const max = Math.max(1, ...points.map((point) => point.amount))
  const magnitude = 10 ** Math.floor(Math.log10(max))
  const ceiling = Math.ceil(max / magnitude) * magnitude
  const charged = summary?.charged ?? 0
  const collected = Math.max(0, charged - (summary?.outstanding ?? 0))
  const collectionRate = charged > 0 ? Math.min(100, (collected / charged) * 100) : 0
  const receiptCount = points.reduce((sum, point) => sum + point.count, 0)
  const moneyInsight = !data
    ? vi
      ? 'Đang chờ số liệu xác nhận.'
      : 'Awaiting confirmed figures.'
    : (summary?.outstanding ?? 0) > 0
      ? vi
        ? `Còn ${money(summary!.outstanding)} hoa hồng cần thu.`
        : `${money(summary!.outstanding)} commission remains outstanding.`
      : charged > 0
        ? vi
          ? 'Đã thu đủ phí phát sinh. Không còn khoản phải thu.'
          : 'All charged fees have been collected. No outstanding commission.'
        : vi
          ? 'Chưa phát sinh phí hoa hồng cho loại tiền này.'
          : 'No commission has been charged in this currency yet.'
  const unavailable = loading
    ? vi
      ? 'Đang tải tiền thực thu…'
      : 'Loading received payments…'
    : vi
      ? 'Chưa tải được số tiền thực thu. Vui lòng làm mới.'
      : 'Received payments could not be loaded. Please refresh.'
  const balances = [
    { label: vi ? 'Hoa hồng còn phải thu' : 'Commission outstanding', value: summary?.outstanding ?? 0 },
    {
      label: vi ? 'Chuyển khoản chờ xác nhận' : 'Transfers awaiting confirmation',
      value: summary?.pendingConfirmation ?? 0,
    },
    { label: vi ? 'Thu dư cần đối soát' : 'Overpayments to reconcile', value: summary?.sellerCredit ?? 0 },
  ]

  return (
    <section className="ad-panel ad-platform-revenue" aria-labelledby="ad-cash-title" aria-busy={loading}>
      <header className="ad-panel-heading">
        <div>
          <span className="ad-section-index">01 / {vi ? 'DÒNG TIỀN' : 'CASH FLOW'}</span>
          <h2 id="ad-cash-title">{vi ? 'Tổng quan doanh thu hoa hồng' : 'Commission revenue overview'}</h2>
          <p>
            {vi
              ? 'Theo dõi tiền thực nhận và tiến độ thu phí trên sàn'
              : 'Track confirmed receipts and marketplace fee collection'}
          </p>
        </div>
        <div className="ad-financial-filters">
          <select
            value={currency}
            aria-label={vi ? 'Loại tiền thực thu' : 'Received payment currency'}
            onChange={(event) => setCurrency(event.target.value)}
          >
            {currencies.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
          <select
            value={days}
            aria-label={vi ? 'Khoảng thời gian thực thu' : 'Received payment date range'}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            <option value={7}>{vi ? '7 ngày qua' : 'Last 7 days'}</option>
            <option value={30}>{vi ? '30 ngày qua' : 'Last 30 days'}</option>
          </select>
        </div>
      </header>
      <div className="ad-cash-layout">
        <div className="ad-cash-activity">
          <div className="ad-cash-period">
            <span>{vi ? `Đã nhận trong ${days} ngày qua` : `Received in the last ${days} days`}</span>
            <strong>{data ? money(total) : '—'}</strong>
            <small>{vi ? 'Theo ngày xác nhận thu tiền' : 'By payment confirmation date'}</small>
          </div>
          {data ? (
            <>
              <div
                className="ad-cash-chart"
                key={`${days}-${currency}-${date.toISOString()}`}
                role="group"
                aria-label={`${vi ? 'Tiền thực nhận theo ngày' : 'Daily confirmed receipts'}: ${money(total)}`}
              >
                <div className="ad-y-axis">
                  {[1, 0.5, 0].map((ratio) => (
                    <span key={ratio}>{compact(ceiling * ratio)}</span>
                  ))}
                </div>
                <div className="ad-plot">
                  <div className="ad-grid-lines" aria-hidden="true">
                    {[0, 1, 2].map((index) => (
                      <span key={index} />
                    ))}
                  </div>

                  <div className="ad-bars">
                    {points.map((point, index) => (
                      <div
                        className="ad-cash-day"
                        role="group"
                        tabIndex={0}
                        key={point.date.toISOString()}
                        aria-label={`${point.date.toLocaleDateString(locale)}: ${money(point.amount)}`}
                        aria-describedby={`ad-cash-tip-${index}`}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') event.currentTarget.blur()
                        }}
                        style={{ '--tip-position': `${((index + 0.5) / days) * 100}%` } as CSSProperties}
                      >
                        <div className="ad-cash-hit">
                          <span className="ad-cash-column" style={{ height: `${(point.amount / ceiling) * 100}%` }}>
                            {days === 7 && point.amount > 0 && (
                              <span className="ad-cash-column-value">{compact(point.amount)}</span>
                            )}
                          </span>
                        </div>
                        <small>
                          {days === 7 || index % 5 === 0 || index === days - 1
                            ? point.date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' })
                            : ''}
                        </small>
                        <div className="ad-chart-tooltip ad-cash-tooltip" id={`ad-cash-tip-${index}`} role="tooltip">
                          <strong>{point.date.toLocaleDateString(locale)}</strong>
                          <span>
                            {vi ? 'Nhận trong ngày' : 'Received today'}
                            <b>{money(point.amount)}</b>
                          </span>
                          <span>
                            {vi ? 'Phiếu thu' : 'Receipts'}
                            <b>{point.count}</b>
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="ad-cash-chart-caption">
                <span>
                  <i />
                  {vi ? 'Tiền thực nhận từng ngày' : 'Confirmed receipts per day'}
                </span>
                <span>
                  {receiptCount} {vi ? 'phiếu thu đã xác nhận trong kỳ' : 'confirmed receipts in period'}
                </span>
              </div>
              {total === 0 && (
                <p className="ad-chart-empty">
                  {vi
                    ? 'Chưa có phiếu thu được xác nhận trong thời gian này.'
                    : 'No confirmed receipts in this period.'}
                </p>
              )}
              <details className="ad-chart-details">
                <summary>{vi ? 'Xem tiền nhận theo ngày' : 'View daily receipts'}</summary>
                <table>
                  <caption className="sr-only">
                    {vi ? 'Hoa hồng thực thu theo ngày' : 'Daily collected commission'}
                  </caption>
                  <thead>
                    <tr>
                      <th>{vi ? 'Ngày' : 'Date'}</th>
                      <th>{vi ? 'Phiếu thu' : 'Receipts'}</th>
                      <th>{currency}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {points.map((point) => (
                      <tr key={point.date.toISOString()}>
                        <td>{point.date.toLocaleDateString(locale)}</td>
                        <td>{point.count}</td>
                        <td>{money(point.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </>
          ) : (
            <div className="ad-placeholder" role="status">
              {unavailable}
            </div>
          )}
        </div>
        <aside className="ad-cash-summary">
          <div className="ad-cash-total">
            <span>{vi ? 'TỔNG TIỀN ĐÃ NHẬN · TOÀN BỘ THỜI GIAN' : 'TOTAL RECEIVED · ALL TIME'}</span>
            <strong>{data ? money(summary?.received ?? 0) : '—'}</strong>
          </div>
          <div className="ad-collection-health">
            <div
              className="ad-collection-gauge"
              role="img"
              aria-label={
                data
                  ? `${vi ? 'Tỷ lệ thu phí' : 'Fee collection rate'}: ${Math.round(collectionRate)}%. ${money(collected)} / ${money(charged)}`
                  : unavailable
              }
            >
              <svg viewBox="0 0 240 142" aria-hidden="true">
                <path
                  d="M22 120 A98 98 0 0 1 218 120"
                  fill="none"
                  stroke="#e6e8d7"
                  strokeWidth="15"
                  strokeLinecap="round"
                />
                <path
                  key={`${currency}-${date.toISOString()}`}
                  className="ad-gauge-fill"
                  d="M22 120 A98 98 0 0 1 218 120"
                  fill="none"
                  stroke="#38834e"
                  strokeWidth="15"
                  strokeLinecap="round"
                  pathLength="100"
                  strokeDasharray={`${collectionRate} 100`}
                />
              </svg>
              <strong>{data ? `${Math.round(collectionRate)}%` : '—'}</strong>
              <span>{vi ? 'phí đã thu' : 'fees collected'}</span>
            </div>
            <div>
              <strong>{vi ? 'Tiến độ thu phí' : 'Collection progress'}</strong>
              <p>{moneyInsight}</p>
              <small>
                {vi ? 'Phí phát sinh:' : 'Fees charged:'} {data ? money(charged) : '—'}
              </small>
            </div>
          </div>
          <dl>
            {balances.map((item) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd>{data ? money(item.value) : '—'}</dd>
              </div>
            ))}
          </dl>
          <Link to="/admin/commissions">{vi ? 'Mở hoa hồng & đối soát →' : 'Open commission & statements →'}</Link>
        </aside>
      </div>
      <p className="ad-value-note">
        {vi
          ? 'Chỉ cộng tiền đã xác nhận thu, gồm cả phiếu thu nhập trực tiếp. Chuyển khoản chờ xác nhận chưa tính vào thực nhận; tiền chờ xác nhận có thể nằm trong số còn phải thu. Thống kê riêng từng loại tiền.'
          : 'Includes confirmed receipts and manually recorded collections. Pending transfers are excluded from received totals and may also be included in outstanding commission. Each currency is reported separately.'}
      </p>
    </section>
  )
}
