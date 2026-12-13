import { useId, type ReactNode } from 'react'
import { Link } from 'react-router'
import OverviewIcon, { type OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { rfqStatus, type RfqPage } from '../../trade/api/tradeApi'
import { buyerSalesPaths } from '../../trade/model/buyerSalesPaths'
import type { OrderActivity } from '../api/workspaceApi'
import { tradeWorkspaceLabels } from '../i18n/workspaceMessages'
import OrderActivityCharts from './OrderActivityCharts'
import '../styles/workspace-overview.css'

type Workspace = 'buyer' | 'seller'

/** Smallest 1-2-5 step (1, 2, 5, 10, 20, 50…) that keeps the tally at 40 marks or fewer. */
function tallyUnit(total: number) {
  for (let magnitude = 1; ; magnitude *= 10)
    for (const step of [1, 2, 5]) if (total <= 40 * step * magnitude) return step * magnitude
}

export function WorkspaceOverviewCard({
  title,
  icon,
  variant,
  links,
  children,
}: {
  title: string
  icon: OverviewIconName
  variant?: 'profile' | 'transactions' | 'buyers'
  links?: { to: string; label: string }[]
  children: ReactNode
}) {
  const headingId = useId()
  return (
    <section className="workspace-overview-card" data-variant={variant} aria-labelledby={headingId}>
      <header>
        <span className="workspace-overview-card-icon">
          <OverviewIcon name={icon} size={20} />
        </span>
        <h2 id={headingId}>{title}</h2>
      </header>
      <div className="workspace-overview-card-body">{children}</div>
      {links && (
        <footer>
          {links.map(({ to, label }) => (
            <Link to={to} key={to}>
              {label}
              <OverviewIcon name="arrow" size={15} />
            </Link>
          ))}
        </footer>
      )}
    </section>
  )
}

export function WorkspaceTransactionCard({
  workspace,
  requests,
  activity,
}: {
  workspace: Workspace
  requests?: RfqPage
  activity?: OrderActivity
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const number = new Intl.NumberFormat(locale)
  const statusCount = (status: string) =>
    activity ? (activity.statuses.find((row) => row.status === status)?.count ?? 0) : undefined
  const seller = workspace === 'seller'
  const rows = [
    { label: vi ? 'Chờ xác nhận' : 'To confirm', count: statusCount('AwaitingConfirmation'), tone: 'pending' },
    { label: vi ? 'Đang thực hiện' : 'In progress', count: statusCount('InProgress'), tone: 'active' },
    { label: vi ? 'Đã hoàn tất' : 'Completed', count: statusCount('Completed'), tone: 'completed' },
    {
      label: vi ? 'Đã hủy / từ chối' : 'Cancelled / Declined',
      count: statusCount('Cancelled'),
      tone: 'cancelled',
    },
  ]
  const orderPeriod = vi ? 'Đơn hàng trong 12 tháng gần nhất' : 'Orders from the last 12 months'
  const total = activity?.total ?? 0
  // At most 40 tally marks: one per order, or one per 2, 5, 10, 20, 50… orders as the total grows.
  const unit = tallyUnit(total)
  const tally = rows.flatMap(({ count, tone }) =>
    Array.from({ length: count ? Math.max(1, Math.round(count / unit)) : 0 }, (_, index) => ({
      key: `${tone}-${index}`,
      tone,
    })),
  )
  const requestsPath = `/${workspace}/requests`
  const recent = seller ? undefined : requests?.items.filter((item) => item.isBuyer).slice(0, 1)
  const pendingOrder = seller ? activity?.latestPendingOrder : null

  return (
    <WorkspaceOverviewCard title={vi ? 'Giao dịch' : 'Transactions'} icon="list" variant="transactions">
      <p className="workspace-overview-note">{orderPeriod}</p>
      <div className="workspace-overview-order-summary">
        <dl className="workspace-overview-order-total">
          <dt>{vi ? (seller ? 'đơn hàng' : 'đơn mua') : seller ? 'orders' : 'purchase orders'}</dt>
          <dd>{activity ? number.format(total) : '—'}</dd>
        </dl>
        <div className="workspace-overview-tally" aria-hidden="true">
          {tally.map(({ key, tone }) => (
            <span key={key} data-tone={tone} />
          ))}
        </div>
        {unit > 1 && (
          <p className="workspace-overview-tally-scale">
            {vi ? `Mỗi vạch ≈ ${number.format(unit)} đơn` : `Each mark ≈ ${number.format(unit)} orders`}
          </p>
        )}
        <dl className="workspace-overview-order-legend">
          {rows.map(({ label, count, tone }) => (
            <div key={tone} data-tone={tone}>
              <dt>{label}</dt>
              <dd>{count === undefined ? '—' : number.format(count)}</dd>
            </div>
          ))}
        </dl>
      </div>
      {pendingOrder && (
        <Link to={`/seller/sales/${pendingOrder.id}`} className="workspace-overview-transaction-link">
          <span>
            {vi ? 'Đơn mới chờ xác nhận' : 'New order awaiting confirmation'}
            <small>
              {pendingOrder.number}
              {pendingOrder.buyerName && ` · ${pendingOrder.buyerName}`}
            </small>
          </span>
          <OverviewIcon name="arrow" size={15} />
        </Link>
      )}
      {seller ? (
        <Link to={requestsPath} className="workspace-overview-transaction-link">
          <span>{vi ? 'Yêu cầu báo giá' : 'Quote requests'}</span>
          {requests && <strong>{number.format(requests.totalCount)}</strong>}
          <OverviewIcon name="arrow" size={15} />
        </Link>
      ) : (
        <>
          <Link to={buyerSalesPaths.Order} className="workspace-overview-transaction-link">
            <span>{tradeWorkspaceLabels.buyerOrders[locale]}</span>
            <OverviewIcon name="arrow" size={15} />
          </Link>
          <Link to={buyerSalesPaths.Quotation} className="workspace-overview-transaction-link">
            <span>{tradeWorkspaceLabels.buyerQuotations[locale]}</span>
            <OverviewIcon name="arrow" size={15} />
          </Link>
          <Link to={requestsPath} className="workspace-overview-transaction-link">
            <span>
              {tradeWorkspaceLabels.buyerQuoteRequests[locale]}
              {recent?.[0] && (
                <small>
                  {vi ? 'Gần nhất: ' : 'Latest: '}
                  {recent[0].subject || recent[0].number} · {rfqStatus(recent[0].status, vi)}
                </small>
              )}
            </span>
            {requests && <strong>{number.format(requests.totalCount)}</strong>}
            <OverviewIcon name="arrow" size={15} />
          </Link>
          <Link to="/buyer/quote-comparison" className="workspace-overview-transaction-link">
            <span>{vi ? 'So sánh báo giá' : 'Compare quotations'}</span>
            <OverviewIcon name="arrow" size={15} />
          </Link>
          <Link className="workspace-overview-primary" to="/buyer/rfqs/new">
            <OverviewIcon name="plus" size={14} />
            {vi ? 'Tạo yêu cầu báo giá' : 'Create quote request'}
          </Link>
        </>
      )}
    </WorkspaceOverviewCard>
  )
}

export default function WorkspaceOverview({
  workspace,
  name,
  nameLoading,
  mark,
  address,
  profileStatus,
  verificationBadge,
  meta,
  attention,
  status,
  work,
  insights,
  children,
}: {
  workspace: Workspace
  name?: string
  nameLoading?: boolean
  mark?: ReactNode
  address?: string
  profileStatus?: ReactNode
  verificationBadge?: ReactNode
  meta?: ReactNode
  attention?: ReactNode
  status?: ReactNode
  work?: ReactNode
  /** Replaces the order charts at the foot of the overview. */
  insights?: ReactNode
  children: ReactNode
}) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const seller = workspace === 'seller'
  const [title, emphasis] = vi
    ? ['Tổng quan', seller ? 'bán hàng' : 'mua hàng']
    : [seller ? 'Seller' : 'Buyer', 'overview']
  const today = new Date()

  return (
    <div className={`workspace-overview workspace-overview--ledger workspace-overview--${workspace}`}>
      <header className="workspace-overview-hero workspace-overview-inner">
        <p className="workspace-overview-seller-header-row">
          <span>{seller ? (vi ? 'Sổ bán hàng' : 'Sales ledger') : vi ? 'Sổ mua hàng' : 'Purchasing ledger'}</span>
          <span className="workspace-overview-seller-header-meta">
            {profileStatus}
            <time dateTime={today.toLocaleDateString('en-CA')}>
              {new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(today)}
            </time>
          </span>
        </p>
        <div className="workspace-overview-seller-identity">
          <div className="workspace-overview-store">
            {mark && <span className="workspace-overview-mark">{mark}</span>}
            <div className="workspace-overview-store-details">
              <h1
                className="workspace-overview-seller-heading"
                aria-busy={nameLoading}
                aria-label={nameLoading ? (vi ? 'Đang tải tên công ty' : 'Loading company name') : undefined}
              >
                {nameLoading ? (
                  <span className="workspace-overview-name-placeholder" aria-hidden="true" />
                ) : (
                  name || `${title} ${emphasis}`
                )}
              </h1>
              {address && <p className="workspace-overview-address">{address}</p>}
              {meta && <div className="workspace-overview-meta">{meta}</div>}
            </div>
          </div>
          {verificationBadge}
        </div>
      </header>

      <div className="workspace-overview-inner">
        {attention && <div className="workspace-overview-attention">{attention}</div>}
        <div className="workspace-overview-cards">{children}</div>
        {status}
      </div>

      {work && (
        <div className="workspace-work-queue">
          <div className="workspace-overview-inner">{work}</div>
        </div>
      )}
      <div className="workspace-overview-activity workspace-overview-inner">
        {insights ?? <OrderActivityCharts workspace={workspace} />}
      </div>
    </div>
  )
}
