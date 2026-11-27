import '../../../shared/styles/page-titles.css'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import type { VerificationCase } from '../../onboarding/api/onboardingApi'
import { orderStatusLabel } from '../../trade/model/orderStatus'
import { stateLabel } from '../../trade/model/salesLabels'
import { getJson } from '../../../shared/api/client'
import OverviewIcon, { type OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import '../styles/admin-overview-dashboard.css'
import AdminRevenueCharts from './AdminRevenueCharts'
import AdminCommissionRevenue, { type RevenueSnapshot } from './AdminCommissionRevenue'

type Order = {
  id: string
  number: string
  buyerName: string
  sellerName: string
  state: string
  workflowStatus?: string | null
  commissionOutstanding?: number
  onHold: boolean
  createdAt: string
  completedAt: string | null
  sellerId: string
  currency: string
  orderAmount: number
}
type OrderPage = { items: Order[]; totalPages: number; totalCount: number }

async function loadOrders(signal: AbortSignal) {
  const path = '/api/v1/admin/marketplace/orders'
  const first = await getJson<OrderPage>(`${path}?page=1`, signal)
  const items = [...first.items]
  // The register API uses fixed page sizes. Include every page in dashboard totals.
  for (let page = 2; page <= first.totalPages; page += 4) {
    const pages = await Promise.all(
      Array.from({ length: Math.min(4, first.totalPages - page + 1) }, (_, i) =>
        getJson<OrderPage>(`${path}?page=${page + i}`, signal),
      ),
    )
    pages.forEach((result) => items.push(...result.items))
  }
  return [...new Map(items.map((order) => [order.id, order])).values()]
}

function orderGroup(order: Order) {
  if (order.completedAt || order.workflowStatus === 'Completed') return 0
  if (order.onHold || order.workflowStatus === 'OnHold') return 2
  if (['Closed', 'Cancelled', 'Declined'].includes(order.state)) return 3
  return 1
}

export default function AdminOverviewDashboard() {
  const { user } = useAuth()
  const { locale, t } = useLocale()
  const vi = locale === 'vi'
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [cases, setCases] = useState<VerificationCase[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [days, setDays] = useState(7)
  const [calendarDate] = useState(() => new Date())
  const [updated, setUpdated] = useState<Date | null>(null)
  const [activeGroup, setActiveGroup] = useState<number | null>(null)
  const [revenue, setRevenue] = useState<RevenueSnapshot | null>(null)
  const [activeSection, setActiveSection] = useState('ad-summary')
  useEffect(() => {
    const updateSection = () => {
      let current = 'ad-summary'
      for (const id of ['ad-summary', 'ad-cash-title', 'ad-recent-title', 'ad-activity-title']) {
        if ((document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= 160) current = id
      }
      setActiveSection(current)
    }
    updateSection()
    window.addEventListener('scroll', updateSection, { passive: true })
    window.addEventListener('resize', updateSection)
    return () => {
      window.removeEventListener('scroll', updateSection)
      window.removeEventListener('resize', updateSection)
    }
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setFailed(false)
    setOrders(null)
    setCases(null)
    setUpdated(null)
    setRevenue(null)
    const before = new Date()
    before.setHours(0, 0, 0, 0)
    before.setDate(before.getDate() + 1)
    const from = new Date(before)
    from.setDate(from.getDate() - 30)
    void Promise.allSettled([
      loadOrders(controller.signal).then((value) => {
        if (!controller.signal.aborted) setOrders(value)
      }),
      getJson<VerificationCase[]>('/api/v1/onboarding/admin/verification', controller.signal).then((value) => {
        if (!controller.signal.aborted) setCases(value)
      }),
      getJson<RevenueSnapshot>(
        `/api/v1/admin/marketplace/revenue?${new URLSearchParams({ from: from.toISOString(), before: before.toISOString() })}`,
        controller.signal,
      ).then((value) => {
        if (!controller.signal.aborted) setRevenue(value)
      }),
    ]).then(([orderResult, caseResult, revenueResult]) => {
      if (controller.signal.aborted) return
      setFailed(
        orderResult.status === 'rejected' || caseResult.status === 'rejected' || revenueResult.status === 'rejected',
      )
      setUpdated(new Date())
      setLoading(false)
    })
    return () => controller.abort()
  }, [attempt, user?.id])

  const number = (n: number | undefined) => (n === undefined ? '—' : new Intl.NumberFormat(locale).format(n))
  const pending = cases?.filter((item) => item.status === 'Submitted').length
  const groups = [0, 1, 2, 3].map((group) => orders?.filter((order) => orderGroup(order) === group).length ?? 0)
  const labels = vi
    ? ['Giao dịch hoàn thành', 'Đang thực hiện', 'Đang tạm dừng', 'Đã đóng / hủy']
    : ['Trade completed', 'In progress', 'On hold', 'Closed / cancelled']
  const colors = ['#2c805b', '#8eac4b', '#d6a328', '#aeafa0']
  const activityColors = ['#2c805b', '#d6a328']
  const stats: { label: string; count?: number; note: string; icon: OverviewIconName; to: string }[] = [
    {
      label: vi ? 'Tổng đơn hàng' : 'Total orders',
      count: orders?.length,
      note: vi ? 'Tất cả đơn hàng trên sàn' : 'All marketplace orders',
      icon: 'box',
      to: '/admin/orders',
    },
    {
      label: vi ? 'Đang thực hiện' : 'In progress',
      count: orders ? groups[1] : undefined,
      note: vi ? 'Đơn hàng đang được xử lý' : 'Orders being processed',
      icon: 'handshake',
      to: '/admin/orders',
    },
    {
      label: vi ? 'Chưa thanh toán hoa hồng' : 'Unpaid commission',
      count: orders ? orders.filter((order) => order.workflowStatus === 'AwaitingCommissionPayment').length : undefined,
      note: vi
        ? 'Đơn đã hoàn thành, seller còn phải trả hoa hồng'
        : 'Completed trades awaiting seller commission payment',
      icon: 'document',
      to: '/admin/orders?state=AwaitingCommissionPayment',
    },
    {
      label: vi ? 'Hồ sơ chờ duyệt' : 'Pending reviews',
      count: pending,
      note: vi ? 'Cần thẩm định người bán' : 'Seller submissions to review',
      icon: 'shield',
      to: '/admin/verification',
    },
  ]
  const today = new Date(updated ?? calendarDate)
  today.setHours(0, 0, 0, 0)
  const points = Array.from({ length: days }, (_, index) => {
    const start = new Date(today)
    start.setDate(start.getDate() - days + index + 1)
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    const inDay = (date: string | null) => date !== null && new Date(date) >= start && new Date(date) < end
    return {
      date: start,
      created: orders?.filter((order) => inDay(order.createdAt)).length ?? 0,
      completed: orders?.filter((order) => inDay(order.completedAt)).length ?? 0,
    }
  })
  const max = Math.max(4, ...points.flatMap((point) => [point.created, point.completed]))
  const ceiling = Math.ceil(max / 4) * 4
  const createdTotal = points.reduce((sum, point) => sum + point.created, 0)
  const completedTotal = points.reduce((sum, point) => sum + point.completed, 0)
  const completionRate = orders?.length ? Math.round((groups[0] / orders.length) * 100) : 0
  let angle = 0
  const segments = groups.map((count, index) => {
    const start = angle
    const length = orders?.length ? (count / orders.length) * 100 : 0
    angle += length
    return { color: colors[index], start, length }
  })
  const groupEvents = (index: number) => ({
    onPointerEnter: () => setActiveGroup(index),
    onPointerLeave: () => setActiveGroup(null),
    onFocus: () => setActiveGroup(index),
    onBlur: () => setActiveGroup(null),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActiveGroup(null)
    },
  })
  const recent = [...(orders ?? [])].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 5)
  const status = (order: Order) =>
    orderStatusLabel({ ...order, kind: 'Order' }, vi) ??
    (order.completedAt ? labels[0] : order.onHold ? labels[2] : stateLabel(order.state, vi))
  const unavailable = loading
    ? vi
      ? 'Đang tải dữ liệu…'
      : 'Loading data…'
    : vi
      ? 'Chưa tải được dữ liệu.'
      : 'Data could not be loaded.'

  return (
    <div className="ad-dashboard">
      <div className="ad-hero">
        <header className="ad-heading">
          <div className="ad-heading-copy">
            <h1 className="workspace-page-title">
              <OverviewIcon name="grid" size={22} />
              {vi ? 'Tổng quan hoạt động' : 'Activity overview'}
            </h1>
            <p>{vi ? 'Theo dõi đơn hàng và hoạt động trên sàn VYGO.' : 'Monitor orders and activity across VYGO.'}</p>
          </div>
          <div className="ad-hero-tools">
            <button
              className="ad-refresh"
              type="button"
              disabled={loading}
              onClick={() => setAttempt((value) => value + 1)}
            >
              <OverviewIcon name="refresh" size={16} />
              {vi ? 'Làm mới dữ liệu' : 'Refresh data'}
            </button>
            <div className="ad-update" role="status">
              {loading ? (
                unavailable
              ) : (
                <>
                  <span />
                  {vi ? 'Cập nhật lúc' : 'Updated at'}{' '}
                  {updated?.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
                </>
              )}
            </div>
          </div>
        </header>
      </div>
      {failed && (
        <ToastNotice variant="error">
          <span>
            {vi ? 'Một số dữ liệu chưa tải được. Vui lòng thử lại.' : 'Some data could not be loaded. Please retry.'}
          </span>
          <button onClick={() => setAttempt((value) => value + 1)}>{t.retry}</button>
        </ToastNotice>
      )}
      <section
        id="ad-summary"
        className="ad-summary"
        aria-label={vi ? 'Chỉ số tổng quan' : 'Overview metrics'}
        aria-busy={loading}
      >
        <div className="ad-summary-caption">
          <span>{vi ? 'HIỆU QUẢ VẬN HÀNH' : 'OPERATIONS AT A GLANCE'}</span>
          <span>{vi ? 'Số liệu toàn bộ thời gian' : 'All-time figures'}</span>
        </div>
        <div className="ad-stats">
          {stats.map((stat) => (
            <Link className="ad-stat" key={stat.label} to={stat.to}>
              <div className="ad-stat-top">
                <span className="ad-stat-icon">
                  <OverviewIcon name={stat.icon} size={20} />
                </span>
                <span>{stat.label}</span>
              </div>
              <strong>{number(stat.count)}</strong>
              <div className="ad-stat-bottom">
                <span>{stat.note}</span>
                <OverviewIcon name="arrow" size={16} />
              </div>
            </Link>
          ))}
        </div>
      </section>
      <nav className="ad-page-nav" aria-label={vi ? 'Các phần trên trang tổng quan' : 'Overview sections'}>
        {[
          { id: 'ad-summary', label: vi ? 'Tổng quan' : 'Overview' },
          { id: 'ad-cash-title', label: vi ? 'Dòng tiền' : 'Cash flow' },
          { id: 'ad-recent-title', label: vi ? 'Đơn hàng gần đây' : 'Recent orders' },
          { id: 'ad-activity-title', label: vi ? 'Phân tích giao dịch' : 'Trade analytics' },
        ].map((item) => (
          <a key={item.id} href={`#${item.id}`} aria-current={activeSection === item.id ? 'location' : undefined}>
            {item.label}
          </a>
        ))}
      </nav>
      <section className="ad-priorities" aria-label={vi ? 'Công việc cần theo dõi' : 'Work to follow up'}>
        <span className="ad-priority-caption">
          <OverviewIcon name="info" size={17} />
          {vi ? 'Cần theo dõi' : 'Follow up'}
        </span>
        <Link to="/admin/verification">
          <span>{vi ? 'Hồ sơ chờ duyệt' : 'Pending reviews'}</span>
          <strong>{number(pending)}</strong>
          <OverviewIcon name="arrow" size={15} />
        </Link>
        <Link to="/admin/orders">
          <span>{vi ? 'Đơn đang tạm dừng' : 'Orders on hold'}</span>
          <strong>{orders ? number(groups[2]) : '—'}</strong>
          <OverviewIcon name="arrow" size={15} />
        </Link>
        <Link to="/admin/orders?state=AwaitingCommissionPayment">
          <span>
            {vi ? 'Đã hoàn thành · Chưa thanh toán hoa hồng' : 'Trade completed · Awaiting commission payment'}
          </span>
          <strong>
            {orders
              ? number(orders.filter((order) => order.workflowStatus === 'AwaitingCommissionPayment').length)
              : '—'}
          </strong>
          <OverviewIcon name="arrow" size={15} />
        </Link>
        <Link to="/admin/commissions">
          <span>{vi ? 'Hoa hồng & đối soát' : 'Commission & statements'}</span>
          <OverviewIcon name="arrow" size={15} />
        </Link>
      </section>
      <AdminCommissionRevenue data={revenue} loading={loading} locale={locale} date={updated ?? calendarDate} />
      <div className="ad-bottom">
        <section className="ad-panel ad-recent" aria-labelledby="ad-recent-title">
          <header className="ad-panel-heading">
            <div>
              <h2 id="ad-recent-title">{vi ? 'Đơn hàng gần đây' : 'Recent orders'}</h2>
              <p>{vi ? '5 đơn được tạo gần nhất trên sàn' : 'The 5 most recently created orders'}</p>
            </div>
            <Link to="/admin/orders">
              {vi ? 'Xem tất cả' : 'View all'}
              <OverviewIcon name="arrow" size={15} />
            </Link>
          </header>
          <div className="ad-table-scroll">
            <table>
              <thead>
                <tr>
                  {(vi
                    ? ['Đơn hàng', 'Người mua / Người bán', 'Ngày tạo', 'Trạng thái']
                    : ['Order', 'Buyer / Seller', 'Created', 'Status']
                  ).map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {recent.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <Link to={`/admin/orders/${order.id}`}>{order.number}</Link>
                    </td>
                    <td>
                      <strong>{order.buyerName}</strong>
                      <small>{order.sellerName}</small>
                    </td>
                    <td>
                      <time dateTime={order.createdAt}>{new Date(order.createdAt).toLocaleDateString(locale)}</time>
                    </td>
                    <td>
                      <span className="ad-badge" data-group={orderGroup(order)}>
                        {status(order)}
                      </span>
                    </td>
                  </tr>
                ))}
                {(!orders || orders.length === 0) && (
                  <tr>
                    <td colSpan={4} className="ad-table-empty">
                      {orders
                        ? vi
                          ? 'Chưa có đơn hàng. Các giao dịch mới sẽ xuất hiện tại đây.'
                          : 'No orders yet. New transactions will appear here.'
                        : unavailable}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <div className="ad-charts">
        <section className="ad-panel ad-activity" aria-labelledby="ad-activity-title" aria-busy={loading}>
          <header className="ad-panel-heading">
            <div>
              <span className="ad-section-index">02 / {vi ? 'NHỊP GIAO DỊCH' : 'ACTIVITY'}</span>
              <h2 id="ad-activity-title">{vi ? 'Hoạt động giao dịch' : 'Order activity'}</h2>
              <p>
                {vi
                  ? 'So sánh số đơn mới và giao dịch hoàn thành mỗi ngày'
                  : 'Compare new and completed trades each day'}
              </p>
            </div>
            <select
              aria-label={vi ? 'Khoảng thời gian biểu đồ' : 'Chart date range'}
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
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
                  <caption className="sr-only">
                    {vi ? 'Số liệu giao dịch theo ngày' : 'Daily transaction figures'}
                  </caption>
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
        <section className="ad-panel ad-distribution" aria-labelledby="ad-distribution-title" aria-busy={loading}>
          <header className="ad-panel-heading">
            <div>
              <span className="ad-section-index">03 / {vi ? 'TIẾN ĐỘ' : 'PROGRESS'}</span>
              <h2 id="ad-distribution-title">{vi ? 'Trạng thái đơn hàng' : 'Order status'}</h2>
              <p>{vi ? 'Cơ cấu trạng thái · toàn bộ thời gian' : 'Status distribution · all time'}</p>
            </div>
            <OverviewIcon name="box" size={19} />
          </header>
          {orders ? (
            <>
              <div
                className="ad-donut"
                role="group"
                aria-label={vi ? 'Biểu đồ trạng thái đơn hàng' : 'Order status chart'}
              >
                <svg key={attempt} viewBox="0 0 172 172" className="ad-donut-ring">
                  <circle cx="86" cy="86" r="75.5" fill="none" stroke="#edf0e9" strokeWidth="21" />
                  {segments.map(
                    (segment, index) =>
                      segment.length > 0 && (
                        <circle
                          className="ad-donut-segment"
                          key={labels[index]}
                          cx="86"
                          cy="86"
                          r="75.5"
                          fill="none"
                          stroke={segment.color}
                          strokeWidth="21"
                          pathLength="100"
                          strokeDasharray={`${segment.length} 100`}
                          strokeDashoffset={-segment.start}
                          transform="rotate(-90 86 86)"
                          tabIndex={0}
                          role="img"
                          aria-label={`${labels[index]}: ${groups[index]} (${Math.round(segment.length)}%)`}
                          data-muted={activeGroup !== null && activeGroup !== index}
                          {...groupEvents(index)}
                          style={{ animationDelay: `${index * 85}ms` }}
                        />
                      ),
                  )}
                </svg>
                <div>
                  <strong>{activeGroup === null ? `${completionRate}%` : number(groups[activeGroup])}</strong>
                  <span>
                    {activeGroup === null ? (vi ? 'giao dịch đã hoàn thành' : 'trades completed') : labels[activeGroup]}
                  </span>
                </div>
                {activeGroup !== null && (
                  <aside className="ad-chart-tooltip ad-donut-tooltip" role="tooltip">
                    <strong>{labels[activeGroup]}</strong>
                    <span>
                      {vi ? 'Số đơn hàng' : 'Orders'}
                      <b>{number(groups[activeGroup])}</b>
                    </span>
                    <span>
                      {vi ? 'Tỷ trọng' : 'Share'}
                      <b>{orders.length ? Math.round((groups[activeGroup] / orders.length) * 100) : 0}%</b>
                    </span>
                  </aside>
                )}
              </div>
              <ul className="ad-status-list">
                {labels.map((label, index) => (
                  <li key={label} tabIndex={0} {...groupEvents(index)} data-active={activeGroup === index}>
                    <span>
                      <i style={{ background: colors[index] }} />
                      {label}
                    </span>
                    <strong>
                      {number(groups[index])}
                      <small>{orders.length ? Math.round((groups[index] / orders.length) * 100) : 0}%</small>
                    </strong>
                  </li>
                ))}
              </ul>
              {orders.length === 0 ? (
                <p className="ad-chart-empty">{vi ? 'Chưa có đơn hàng trên sàn.' : 'No marketplace orders yet.'}</p>
              ) : (
                <p className="ad-chart-insight" data-attention={groups[2] > 0}>
                  <span className="ad-insight-mark">{groups[2] > 0 ? '!' : '✓'}</span>
                  {groups[2] > 0
                    ? vi
                      ? `${number(groups[2])} đơn đang tạm dừng. Cần kiểm tra vụ việc.`
                      : `${number(groups[2])} orders on hold. Review open cases.`
                    : groups[1] > 0
                      ? vi
                        ? `${number(groups[1])} đơn đang thực hiện, không có đơn tạm dừng.`
                        : `${number(groups[1])} orders in progress; none on hold.`
                      : vi
                        ? `${number(groups[0])}/${number(orders.length)} giao dịch đã hoàn thành, không có đơn đang thực hiện.`
                        : `${number(groups[0])}/${number(orders.length)} trades completed; none in progress.`}
                </p>
              )}
            </>
          ) : (
            <div className="ad-placeholder">{unavailable}</div>
          )}
        </section>
      </div>
      <AdminRevenueCharts orders={orders} loading={loading} locale={locale} date={updated ?? calendarDate} />
      <details className="admin-review-note">
        <summary>
          <OverviewIcon name="shield" size={18} />
          <span>{vi ? 'Nguyên tắc thẩm định hồ sơ' : 'Document review guidelines'}</span>
          <OverviewIcon name="down" size={15} />
        </summary>
        <p>
          {vi
            ? 'Đối chiếu bản gốc và ghi rõ nguồn kiểm tra trước khi duyệt L1. Chỉ duyệt L2 sau khi L1 của cùng bộ giấy tờ được duyệt và chứng nhận đã được kiểm tra.'
            : 'Review originals and record your sources before approving L1. L2 requires approval of the same L1 evidence and certificate reviews.'}
        </p>
      </details>
    </div>
  )
}
