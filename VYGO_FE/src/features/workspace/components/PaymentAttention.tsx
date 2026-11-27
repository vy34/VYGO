import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { request } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import '../styles/payment-attention.css'

type Status = 'Overdue' | 'Today' | 'Upcoming' | 'Pending'
type PaymentAttentionRow = {
  orderId: string
  orderNumber: string
  partnerName: string
  currency: string
  installmentKey: string
  label: string
  dueOn: string | null
  overdueDays: number
  status: Status
  amount: number
}
const statuses: Status[] = ['Overdue', 'Today', 'Upcoming', 'Pending']

export default function PaymentAttention({
  workspace,
  compact = false,
}: {
  workspace: 'buyer' | 'seller'
  compact?: boolean
}) {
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
        const data = await request<PaymentAttentionRow[]>(`/api/v1/sales/payment-attention?workspace=${workspace}`, {
          signal: controller.signal,
        })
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
  const labels: Record<Status, string> = {
    Overdue: vi ? 'Quá hạn' : 'Overdue',
    Today: vi ? 'Đến hạn hôm nay' : 'Due today',
    Upcoming: vi ? 'Sắp đến hạn · 7 ngày tới' : 'Due in the next 7 days',
    Pending: buyer
      ? vi
        ? 'Khai báo thủ công · Chờ xác nhận'
        : 'Manual payments · Awaiting confirmation'
      : vi
        ? 'Khoản thủ công cần xác nhận'
        : 'Manual payments to confirm',
  }
  const visibleStatuses = statuses.filter(
    (status) => status !== 'Pending' || rows?.some((row) => row.status === 'Pending'),
  )
  const active =
    selected && visibleStatuses.includes(selected)
      ? selected
      : (visibleStatuses.find((status) => rows?.some((row) => row.status === status)) ?? 'Today')
  const filtered = rows?.filter((row) => row.status === active) ?? []
  const money = (amount: number, currency: string) =>
    new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount)
  function totals(status: Status) {
    const currencies = new Map<string, number>()
    for (const row of rows ?? [])
      if (row.status === status) currencies.set(row.currency, (currencies.get(row.currency) ?? 0) + row.amount)
    return [...currencies].map(([currency, amount]) => money(amount, currency)).join(' · ')
  }
  return (
    <section
      className={`payment-attention${compact ? ' payment-attention-compact' : ''}`}
      aria-label={vi ? 'Theo dõi hạn thanh toán' : 'Payment deadlines'}
    >
      <header>
        <div>
          <h2>
            {buyer
              ? vi
                ? 'Thanh toán cần theo dõi'
                : 'Payments to track'
              : vi
                ? 'Thu tiền cần theo dõi'
                : 'Receivables to track'}
          </h2>
        </div>
      </header>
      <p className="payment-attention-guide">
        {buyer
          ? vi
            ? 'Mở đơn hàng, chọn đợt thanh toán để chuyển khoản bằng QR. Khoản chuyển đúng QR được tự động ghi nhận khi ngân hàng xác nhận.'
            : 'Open an order and select an installment to pay by QR. Transfers using the QR are recorded automatically once confirmed by the bank.'
          : vi
            ? 'Theo dõi số tiền còn phải thu theo từng đợt. Khoản chuyển đúng QR được tự động ghi nhận khi ngân hàng xác nhận.'
            : 'Track outstanding receivables by installment. Transfers using the QR are recorded automatically once confirmed by the bank.'}
      </p>
      {failed && (
        <p className="payment-attention-error" role="alert">
          {vi ? 'Chưa cập nhật được hạn thanh toán.' : 'Could not update payment deadlines.'}{' '}
          <button type="button" onClick={() => setAttempt((value) => value + 1)}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </p>
      )}
      {!rows ? (
        !failed && <p role="status">{vi ? 'Đang tải hạn thanh toán…' : 'Loading payment deadlines…'}</p>
      ) : (
        <>
          <div
            className="payment-attention-filters"
            role="group"
            aria-label={vi ? 'Lọc khoản thanh toán' : 'Filter payments'}
          >
            {visibleStatuses.map((status) => (
              <button
                key={status}
                type="button"
                data-status={status}
                aria-pressed={active === status}
                onClick={() => setSelected(status)}
              >
                <span>{labels[status]}</span>
                <strong>
                  {rows.filter((row) => row.status === status).length} {vi ? 'khoản' : 'payments'}
                </strong>
                <small>{totals(status)}</small>
              </button>
            ))}
          </div>
          <div className="payment-attention-details">
            <h3>
              {labels[active]} ({filtered.length})
            </h3>
            {active === 'Pending' && (
              <p className="payment-attention-help">
                {buyer
                  ? vi
                    ? 'Chỉ gồm khoản khai báo thủ công đang chờ người bán xác nhận. Kiểm tra trạng thái trên đơn trước khi thanh toán thêm.'
                    : 'Only manual declarations awaiting seller confirmation appear here. Check the order status before paying again.'
                  : vi
                    ? 'Chỉ gồm khoản khai báo thủ công. Mở đơn hàng để kiểm tra và xác nhận số tiền thực nhận.'
                    : 'Only manual declarations appear here. Open the order to review and confirm the amount received.'}
              </p>
            )}
            {filtered.length === 0 ? (
              <p className="payment-attention-empty">
                {rows.length === 0
                  ? buyer
                    ? vi
                      ? 'Không có khoản cần thanh toán trong 7 ngày tới hoặc khai báo thủ công chờ xác nhận.'
                      : 'No payments due within the next 7 days or manual declarations awaiting confirmation.'
                    : vi
                      ? 'Không có khoản cần thu trong 7 ngày tới hoặc khai báo thủ công cần xác nhận.'
                      : 'No receivables due within the next 7 days or manual declarations to confirm.'
                  : vi
                    ? 'Không có khoản thanh toán trong nhóm này.'
                    : 'No payments in this group.'}
              </p>
            ) : (
              <ul>
                {filtered.map((row) => (
                  <li key={`${row.orderId}:${row.installmentKey}:${row.status}`}>
                    <Link to={`/${workspace}/sales/${row.orderId}`}>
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
                        <small>
                          {active === 'Pending' && !buyer
                            ? vi
                              ? 'Kiểm tra và xác nhận'
                              : 'Review and confirm'
                            : vi
                              ? 'Mở đơn hàng'
                              : 'Open order'}{' '}
                          →
                        </small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  )
}
