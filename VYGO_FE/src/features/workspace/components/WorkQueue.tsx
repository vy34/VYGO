import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router'
import { workspaceApi } from '../api/workspaceApi'
import type { PaymentAttentionRow, PaymentAttentionStatus, WorkAttention } from '../api/workspaceApi'
import { salesApi } from '../../trade/api/salesApi'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { formatCalendarDate } from '../../../shared/i18n/calendarDate'
import { useAuth } from '../../auth/providers/AuthProvider'
import '../styles/work-queue.css'

type Tone = PaymentAttentionStatus | 'Commission'
type Item = {
  key: string
  tone: Tone
  state: string
  orderNumber: string
  partner: string
  detail?: string
  value: string
  href: string
}
type CommissionOrder = Awaited<ReturnType<typeof salesApi.list>>['items'][number]

/* Most urgent first. */
const toneOrder: Tone[] = ['Overdue', 'Today', 'Commission', 'Upcoming', 'Pending']
const visibleRows = 3

export default function WorkQueue({ workspace }: { workspace: 'buyer' | 'seller' }) {
  const { locale } = useLocale()
  const { user } = useAuth()
  const vi = locale === 'vi'
  const buyer = workspace === 'buyer'
  const headingRef = useRef<HTMLHeadingElement>(null)
  const popupViewRef = useRef<HTMLButtonElement>(null)
  const [attention, setAttention] = useState<WorkAttention | null>(null)
  const [commission, setCommission] = useState<CommissionOrder[] | null>(buyer ? [] : null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  // Shown on every visit to the overview; closing it only hides it for this view.
  const [popupDismissed, setPopupDismissed] = useState(false)

  // Order deadlines refresh every minute, on focus and after a bank payment.
  useEffect(() => {
    const controller = new AbortController()
    let fetching = false
    setAttention(null)
    setFailed(false)
    async function refresh() {
      if (fetching || document.visibilityState === 'hidden') return
      fetching = true
      try {
        const data = await workspaceApi.workAttention(workspace, controller.signal)
        if (!controller.signal.aborted) setAttention(data)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally {
        fetching = false
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 60000)
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    window.addEventListener('vygo:bank-payment', onFocus)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
      window.removeEventListener('vygo:bank-payment', onFocus)
    }
  }, [workspace, user?.id, attempt])

  // Sellers also settle VYGO commission.
  useEffect(() => {
    if (buyer) return
    const controller = new AbortController()
    setCommission(null)
    void salesApi
      .list('Order', '', '', 1, controller.signal, undefined, undefined, undefined, 'Commission')
      .then((page) => {
        if (!controller.signal.aborted) setCommission(page.items)
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true)
      })
    return () => controller.abort()
  }, [buyer, user?.id, attempt])

  const money = (amount: number, currency: string) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount)
  const date = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(locale)
  const stateText: Record<PaymentAttentionStatus, (row: PaymentAttentionRow) => string> = {
    Overdue: (row) => `${vi ? 'Quá hạn' : 'Overdue'} ${row.overdueDays} ${vi ? 'ngày' : 'days'}`,
    Today: () => (vi ? 'Đến hạn hôm nay' : 'Due today'),
    Upcoming: (row) => (row.dueOn ? `${vi ? 'Hạn' : 'Due'} ${date(row.dueOn)}` : vi ? 'Sắp đến hạn' : 'Due soon'),
    Pending: () =>
      buyer ? (vi ? 'Chờ người bán xác nhận' : 'Awaiting seller') : vi ? 'Chờ bạn xác nhận' : 'To confirm',
  }
  const chipText: Record<Tone, string> = vi
    ? {
        Overdue: 'quá hạn',
        Today: 'đến hạn hôm nay',
        Upcoming: 'sắp đến hạn',
        Pending: 'chờ xác nhận',
        Commission: 'hoa hồng chờ tất toán',
      }
    : {
        Overdue: 'overdue',
        Today: 'due today',
        Upcoming: 'due soon',
        Pending: 'awaiting confirmation',
        Commission: 'commission to settle',
      }

  const shipmentState = {
    Overdue: vi ? 'Quá hạn bàn giao' : 'Shipment overdue',
    Today: vi ? 'Bàn giao hôm nay' : 'Shipment due today',
    Upcoming: vi ? 'Sắp đến hạn bàn giao' : 'Shipment due soon',
  }
  const shipments = attention?.shipments ?? []
  const items: Item[] = [
    ...shipments.map((row) => ({
      key: `shipment:${row.orderId}`,
      tone: row.status,
      state: shipmentState[row.status],
      orderNumber: row.orderNumber,
      partner: row.partnerName,
      value: formatCalendarDate(row.dueOn, locale),
      href: `/seller/sales/${row.orderId}?tab=delivery`,
    })),
    ...(attention?.payments ?? []).map((row) => ({
      key: `${row.orderId}:${row.installmentKey}:${row.status}`,
      tone: row.status as Tone,
      state: stateText[row.status](row),
      orderNumber: row.orderNumber,
      partner: row.partnerName,
      detail: row.label,
      value: money(row.amount, row.currency),
      href: `/${workspace}/sales/${row.orderId}${buyer ? '' : '?tab=payment'}`,
    })),
    ...(commission ?? []).map((order) => ({
      key: `commission:${order.id}`,
      tone: 'Commission' as Tone,
      state:
        order.workflowStatus === 'AwaitingCommissionConfirmation'
          ? vi
            ? 'Hoa hồng · chờ VYGO xác nhận'
            : 'Commission · awaiting VYGO'
          : order.workflowStatus === 'AwaitingCommissionPolicy'
            ? vi
              ? 'Hoa hồng · chờ chính sách'
              : 'Commission · awaiting policy'
            : vi
              ? 'Hoa hồng chưa thanh toán'
              : 'Commission unpaid',
      orderNumber: order.number,
      partner: order.buyerName,
      value:
        order.workflowStatus === 'AwaitingCommissionPolicy'
          ? '—'
          : money(order.commissionOutstanding ?? 0, order.currency),
      href: `/seller/sales/${order.id}?tab=commission`,
    })),
  ].sort((a, b) => toneOrder.indexOf(a.tone) - toneOrder.indexOf(b.tone))

  const loading = attention === null || commission === null
  const counts = toneOrder
    .map((tone) => ({ tone, count: items.filter((item) => item.tone === tone).length }))
    .filter((group) => group.count > 0)
  const shown = expanded ? items : items.slice(0, visibleRows)
  const showPopup = !popupDismissed && !detailsOpen && !loading && items.length > 0
  const chips = counts.map(({ tone, count }, index) => (
    <span key={tone} data-tone={tone} style={{ '--chip-index': index } as CSSProperties}>
      {tone === 'Upcoming' && <OverviewIcon name="bell" size={13} />}
      {`${count} ${vi ? 'việc ' : ''}${chipText[tone]}`}
    </span>
  ))
  const allOrders = (
    <Link className="work-queue-all" to={`/${workspace}/sales`}>
      {vi ? 'Tất cả đơn hàng' : 'All orders'}
      <OverviewIcon name="arrow" size={14} />
    </Link>
  )
  const errorNotice = failed && (
    <p className="work-queue-error" role="alert">
      {vi ? 'Một số việc chưa tải được.' : 'Some tasks could not be loaded.'}
      <button type="button" onClick={() => setAttempt((value) => value + 1)}>
        {vi ? 'Thử lại' : 'Retry'}
      </button>
    </p>
  )

  function openFromPopup() {
    flushSync(() => setDetailsOpen(true))
    const heading = headingRef.current
    heading?.closest('section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    heading?.focus({ preventScroll: true })
  }

  function closeDetails() {
    flushSync(() => setDetailsOpen(false))
    popupViewRef.current?.focus({ preventScroll: true })
  }

  return (
    <div className="work-queue work-queue--inline">
      {detailsOpen ? (
        <section aria-labelledby={`${workspace}-work-heading`}>
          <header className="work-queue-header">
            <h2 id={`${workspace}-work-heading`} ref={headingRef} className="work-queue-title" tabIndex={-1}>
              <OverviewIcon name="bell" size={16} />
              {vi ? 'Thông báo công việc' : 'Work updates'}
            </h2>
            <button type="button" className="work-queue-details-toggle" onClick={closeDetails}>
              {vi ? 'Thu gọn' : 'Hide details'}
              <OverviewIcon name="down" size={15} />
            </button>
          </header>

          {errorNotice}

          {loading && !failed ? (
            <p className="work-queue-empty" role="status">
              {vi ? 'Đang tải việc cần làm…' : 'Loading tasks…'}
            </p>
          ) : items.length === 0 && !failed ? (
            <p className="work-queue-empty" role="status">
              <OverviewIcon name="check" size={16} />
              {vi ? 'Không có việc cần xử lý.' : 'Nothing needs your attention.'}
            </p>
          ) : items.length > 0 ? (
            <div>
              <div className="work-queue-columns" aria-hidden="true">
                <span>{vi ? 'Tình trạng' : 'Status'}</span>
                <span>{vi ? 'Đơn hàng' : 'Order'}</span>
                <span>{buyer ? (vi ? 'Người bán' : 'Seller') : vi ? 'Người mua' : 'Buyer'}</span>
                <span>
                  {shipments.length ? (vi ? 'Hạn / Số tiền' : 'Due date / Amount') : vi ? 'Số tiền' : 'Amount'}
                </span>
              </div>
              <ul className="work-queue-list">
                {shown.map((item) => (
                  <li key={item.key} data-tone={item.tone}>
                    <Link to={item.href} data-who={`${item.orderNumber} · ${item.partner}`}>
                      <span className="work-queue-state">{item.state}</span>
                      <strong className="work-queue-order">{item.orderNumber}</strong>
                      <span className="work-queue-partner">
                        {item.partner}
                        {item.detail && <span> · {item.detail}</span>}
                      </span>
                      <strong className="work-queue-amount">{item.value}</strong>
                      <OverviewIcon name="arrow" size={15} />
                    </Link>
                  </li>
                ))}
              </ul>
              {items.length > visibleRows && (
                <button type="button" className="work-queue-more" onClick={() => setExpanded((value) => !value)}>
                  {expanded
                    ? vi
                      ? 'Thu gọn'
                      : 'Show less'
                    : vi
                      ? `Xem thêm ${items.length - visibleRows} việc`
                      : `Show ${items.length - visibleRows} more`}
                </button>
              )}
              {buyer && attention?.payments.some((row) => row.status !== 'Pending') && (
                <p className="work-queue-note">
                  {vi
                    ? 'Mở đơn để lấy mã QR cho từng đợt thanh toán.'
                    : 'Open an order for each installment’s QR code.'}
                </p>
              )}
              {allOrders}
            </div>
          ) : null}
        </section>
      ) : (
        errorNotice
      )}

      {showPopup && (
        <div
          className="work-queue-popup"
          role="status"
          aria-live="polite"
          aria-label={vi ? 'Việc cần xử lý' : 'Tasks needing attention'}
        >
          <span className="work-queue-chips">{chips}</span>
          <button ref={popupViewRef} type="button" className="work-queue-popup-view" onClick={openFromPopup}>
            {vi ? 'Xem chi tiết' : 'View details'}
            <OverviewIcon name="arrow" size={14} />
          </button>
          <button
            type="button"
            className="work-queue-popup-close"
            onClick={() => setPopupDismissed(true)}
            aria-label={vi ? 'Đóng thông báo' : 'Dismiss'}
          >
            <OverviewIcon name="close" size={14} />
          </button>
        </div>
      )}
    </div>
  )
}
