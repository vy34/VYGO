import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { workspaceApi } from '../api/workspaceApi'
import type { PaymentAttentionRow, PaymentAttentionStatus as Status } from '../api/workspaceApi'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import '../styles/payment-attention.css'

const statuses: Status[] = ['Overdue', 'Today', 'Upcoming', 'Pending']
const receivableStatuses: Status[] = ['Overdue', 'Pending', 'Today', 'Upcoming']

export default function PaymentAttention({ workspace }: { workspace: 'buyer' | 'seller' }) {
  const { locale } = useLocale()
  const vi = locale === 'vi'
  const buyer = workspace === 'buyer'
  const { user } = useAuth()
  const [rows, setRows] = useState<PaymentAttentionRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState<Status | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    let fetching = false
    setRows(null)
    setFailed(false)
    setSelected(null)
    async function refresh() {
      if (fetching || document.visibilityState === 'hidden') return
      fetching = true
      try {
        const data = await workspaceApi.paymentAttention(workspace, controller.signal)
        if (!controller.signal.aborted) {
          setRows(data)
          setFailed(false)
        }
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
  const labels: Record<Status, [string, string]> = {
    Overdue: vi ? ['Quá hạn', 'quá hạn'] : ['Overdue', 'overdue'],
    Today: vi ? ['Đến hạn hôm nay', 'đến hạn hôm nay'] : ['Due today', 'due today'],
    Upcoming: vi ? ['Sắp đến hạn · 7 ngày tới', 'sắp đến hạn'] : ['Due in the next 7 days', 'due soon'],
    Pending: vi ? ['Chờ xác nhận', 'chờ xác nhận'] : ['Awaiting confirmation', 'awaiting confirmation'],
  }
  const groups = (buyer ? statuses : receivableStatuses)
    .map((status) => ({ status, rows: rows?.filter((row) => row.status === status) ?? [] }))
    .filter((group) => group.rows.length > 0)
  const active = groups.find((group) => group.status === selected) ?? groups[0]
  const compact = !failed && !active
  const money = (amount: number, currency: string) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount)
  function totals(groupRows: PaymentAttentionRow[]) {
    const currencies = new Map<string, number>()
    for (const row of groupRows) {
      currencies.set(row.currency, (currencies.get(row.currency) ?? 0) + row.amount)
    }
    return [...currencies].map(([currency, amount]) => money(amount, currency)).join(' · ')
  }
  return (
    <section
      className={`payment-attention${compact ? ' workspace-work-notice' : ''}`}
      aria-label={
        buyer ? (vi ? 'Theo dõi hạn thanh toán' : 'Payment deadlines') : vi ? 'Theo dõi khoản cần thu' : 'Receivables'
      }
    >
      {failed && (
        <p className="payment-attention-error" role="alert">
          {vi ? 'Chưa cập nhật được hạn thanh toán.' : 'Could not update payment deadlines.'}{' '}
          <button type="button" onClick={() => setAttempt((value) => value + 1)}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </p>
      )}
      {compact ? (
        <p className="workspace-work-notice-text" role="status">
          {!rows
            ? vi
              ? 'Đang tải hạn thanh toán…'
              : 'Loading payment deadlines…'
            : buyer
              ? vi
                ? 'Chưa có khoản thanh toán cần theo dõi.'
                : 'No payments need attention.'
              : vi
                ? 'Không có khoản thu cần theo dõi.'
                : 'No receivables need attention.'}
        </p>
      ) : active ? (
        <details className="payment-attention-disclosure">
          <summary className="payment-attention-summary">
            <span className="payment-attention-counts">
              {groups.map(({ status, rows: groupRows }) => (
                <span key={status} data-status={status}>
                  {status === 'Upcoming' && <OverviewIcon name="bell" size={13} />}
                  {`${groupRows.length} ${vi ? 'khoản ' : ''}${labels[status][1]}`}
                </span>
              ))}
            </span>
            <span className="payment-attention-toggle">
              <span className="payment-attention-show">{vi ? 'Xem chi tiết' : 'View details'}</span>
              <span className="payment-attention-hide">{vi ? 'Thu gọn' : 'Collapse'}</span>
            </span>
          </summary>
          <div className="payment-attention-details">
            {groups.length > 1 && (
              <div
                className="payment-attention-filters"
                role="group"
                aria-label={vi ? 'Lọc khoản thanh toán' : 'Filter payments'}
              >
                {groups.map(({ status }) => (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={active.status === status}
                    onClick={() => setSelected(status)}
                  >
                    {labels[status][0]}
                  </button>
                ))}
              </div>
            )}
            <div className="payment-attention-total">
              <span>{groups.length === 1 ? labels[active.status][0] : vi ? 'Tổng tiền' : 'Total'}</span>
              <strong>{totals(active.rows)}</strong>
            </div>
            {buyer && active.status !== 'Pending' && (
              <p className="payment-attention-guide">
                {vi ? 'Mở đơn để lấy mã QR cho từng đợt thanh toán.' : 'Open the order for each installment’s QR code.'}
              </p>
            )}
            {active.status === 'Pending' && (
              <p className="payment-attention-guide">
                {buyer
                  ? vi
                    ? 'Khoản khai báo thủ công đang chờ người bán xác nhận. Kiểm tra đơn trước khi thanh toán thêm.'
                    : 'The seller still needs to confirm these manual payments. Check the order before paying again.'
                  : vi
                    ? 'Mở đơn để kiểm tra khoản khai báo thủ công và xác nhận số tiền thực nhận.'
                    : 'Open the order to check the manual payment and confirm the amount received.'}
              </p>
            )}
            <ul>
              {active.rows.map((row) => (
                <li key={`${row.orderId}:${row.installmentKey}:${row.status}`} data-status={row.status}>
                  <Link to={`/${workspace}/sales/${row.orderId}${buyer ? '' : '?tab=payment'}`}>
                    <span>
                      <strong>{row.orderNumber}</strong>
                      <span>
                        {row.partnerName} · {row.label}
                      </span>
                    </span>
                    <span className="payment-attention-amount">
                      <strong>{money(row.amount, row.currency)}</strong>
                      <span>
                        {row.status === 'Overdue'
                          ? `${vi ? 'Quá hạn' : 'Overdue'} ${row.overdueDays} ${vi ? 'ngày' : 'days'} · `
                          : ''}
                        {row.dueOn
                          ? `${vi ? 'Hạn' : 'Due'}: ${new Date(`${row.dueOn}T00:00:00`).toLocaleDateString(locale)}`
                          : vi
                            ? 'Chưa xác định hạn'
                            : 'Due date not set'}
                      </span>
                    </span>
                    <OverviewIcon name="arrow" size={16} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </details>
      ) : null}
    </section>
  )
}
