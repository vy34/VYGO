import '../../../shared/styles/page-titles.css'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/providers/AuthProvider'
import type { VerificationCase } from '../../onboarding/api/onboardingApi'
import { l3Api } from '../../onboarding/api/l3Api'
import { verificationApi } from '../../onboarding/api/verificationApi'
import type { MarketplaceOrder as Order } from '../../trade/api/marketplaceApi'
import OverviewIcon, { type OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import '../styles/admin-overview-dashboard.css'
import AdminRevenueCharts from './AdminRevenueCharts'
import AdminCommissionRevenue from './AdminCommissionRevenue'
import AdminRecentOrders from './AdminRecentOrders'
import AdminOrderActivityChart from './AdminOrderActivityChart'
import AdminOrderStatusChart from './AdminOrderStatusChart'
import { loadOrders, orderGroup } from '../model/adminOverview'
import { workspaceApi } from '../api/workspaceApi'
import type { RevenueSnapshot } from '../api/workspaceApi'

export default function AdminOverviewDashboard() {
  const { user } = useAuth()
  const { locale, t } = useLocale()
  const vi = locale === 'vi'
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [cases, setCases] = useState<VerificationCase[] | null>(null)
  const [l3Pending, setL3Pending] = useState<number | null>(null)
  const [l3Failed, setL3Failed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [days, setDays] = useState(7)
  const [calendarDate] = useState(() => new Date())
  const [updated, setUpdated] = useState<Date | null>(null)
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
      verificationApi.cases(true, controller.signal).then((value) => {
        if (!controller.signal.aborted) setCases(value)
      }),
      workspaceApi.revenue(from, before, controller.signal).then((value) => {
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

  useEffect(() => {
    const controller = new AbortController()
    let refreshing = false
    const refresh = async () => {
      if (refreshing) return
      refreshing = true
      try {
        const count = await l3Api.pendingCount(controller.signal)
        if (!controller.signal.aborted) {
          setL3Pending(count)
          setL3Failed(false)
        }
      } catch {
        if (!controller.signal.aborted) setL3Failed(true)
      } finally {
        refreshing = false
      }
    }
    const onFocus = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    void refresh()
    const timer = window.setInterval(onFocus, 15000)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [attempt, user?.id])

  const number = (n: number | undefined) => (n === undefined ? '—' : new Intl.NumberFormat(locale).format(n))
  const basePending = cases?.filter((item) => item.status === 'Submitted').length
  const pending = basePending === undefined || l3Pending === null ? undefined : basePending + l3Pending
  const verificationLink = !basePending && l3Pending ? '/admin/verification?tab=l3' : '/admin/verification'
  const groups = [0, 1, 2, 3].map((group) => orders?.filter((order) => orderGroup(order) === group).length ?? 0)
  const labels = vi
    ? ['Giao dịch hoàn thành', 'Đang xử lý', 'Đang tạm dừng', 'Đã hủy / từ chối']
    : ['Trade completed', 'In process', 'On hold', 'Cancelled / declined']
  const stats: { label: string; count?: number; note: string; icon: OverviewIconName; to: string }[] = [
    {
      label: vi ? 'Tổng đơn hàng' : 'Total orders',
      count: orders?.length,
      note: vi ? 'Tất cả đơn hàng trên sàn' : 'All marketplace orders',
      icon: 'box',
      to: '/admin/orders',
    },
    {
      label: vi ? 'Đang xử lý' : 'In process',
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
      to: verificationLink,
    },
  ]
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
      {(failed || l3Failed) && (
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
        <Link to={verificationLink}>
          <span>{vi ? 'Hồ sơ chờ duyệt' : 'Pending reviews'}</span>
          <strong>{number(pending)}</strong>
          <OverviewIcon name="arrow" size={15} />
        </Link>
        <Link to="/admin/orders?state=OnHold">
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
        <AdminRecentOrders orders={orders} locale={locale} vi={vi} unavailable={unavailable} />
      </div>
      <div className="ad-charts">
        <AdminOrderActivityChart
          orders={orders}
          date={updated ?? calendarDate}
          days={days}
          onDays={setDays}
          attempt={attempt}
          loading={loading}
          locale={locale}
          vi={vi}
          number={number}
          unavailable={unavailable}
        />
        <AdminOrderStatusChart
          orders={orders}
          groups={groups}
          labels={labels}
          attempt={attempt}
          loading={loading}
          vi={vi}
          number={number}
          unavailable={unavailable}
        />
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
