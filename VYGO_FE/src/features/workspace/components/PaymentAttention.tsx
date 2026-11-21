import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { request } from '../../../shared/api/client'
import { useLocale } from '../../../shared/i18n/LocaleProvider'
import { useAuth } from '../../auth/providers/AuthProvider'
import '../styles/payment-attention.css'

type Status = 'Overdue' | 'Today' | 'Upcoming' | 'Pending'
type PaymentAttentionRow = {
  orderId: string; orderNumber: string; partnerName: string; currency: string
  installmentKey: string; label: string; dueOn: string | null; overdueDays: number; status: Status; amount: number
}
const statuses: Status[] = ['Overdue', 'Today', 'Upcoming', 'Pending']

export default function PaymentAttention({ workspace, compact = false }: { workspace: 'buyer' | 'seller'; compact?: boolean }) {
  const { locale } = useLocale(); const vi = locale === 'vi'; const buyer = workspace === 'buyer'
  const { user } = useAuth()
  const [rows, setRows] = useState<PaymentAttentionRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState<Status | null>(null)
  useEffect(() => {
    const controller = new AbortController(); let fetching = false
    setRows(null); setFailed(false)
    async function refresh() {
      if (fetching || document.visibilityState === 'hidden') return
      fetching = true
      try {
        const data = await request<PaymentAttentionRow[]>(`/api/v1/sales/payment-attention?workspace=${workspace}`, { signal: controller.signal })
        if (!controller.signal.aborted) { setRows(data); setFailed(false) }
      } catch { if (!controller.signal.aborted) setFailed(true) }
      finally { fetching = false }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 60000)
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus); document.addEventListener('visibilitychange', onFocus)
    return () => {
      controller.abort(); window.clearInterval(timer)
      window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus)
    }
  }, [workspace, user?.id, attempt])
  const labels: Record<Status, string> = {
    Overdue: vi ? 'Quá hạn' : 'Overdue', Today: vi ? 'Đến hạn hôm nay' : 'Due today',
    Upcoming: vi ? 'Sắp đến hạn · 3 ngày tới' : 'Due in the next 3 days',
    Pending: buyer ? (vi ? 'Đã khai báo · Chờ xác nhận' : 'Declared · Awaiting confirmation') : (vi ? 'Cần xác nhận nhận tiền' : 'Payments to confirm'),
  }
  const active = selected ?? statuses.find(status => rows?.some(row => row.status === status)) ?? 'Today'
  const filtered = rows?.filter(row => row.status === active) ?? []
  const money = (amount: number, currency: string) => new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount)
  function totals(status: Status) {
    const currencies = new Map<string, number>()
    for (const row of rows ?? []) if (row.status === status) currencies.set(row.currency, (currencies.get(row.currency) ?? 0) + row.amount)
    return [...currencies].map(([currency, amount]) => money(amount, currency)).join(' · ')
  }
  return <section className={`payment-attention${compact ? ' payment-attention-compact' : ''}`} aria-label={vi ? 'Theo dõi hạn thanh toán' : 'Payment deadlines'}>
    <header><div><h2>{buyer ? (vi ? 'Thanh toán cần theo dõi' : 'Payments to track') : (vi ? 'Thu tiền cần theo dõi' : 'Receivables to track')}</h2>
      {!compact && <p>{buyer ? (vi ? 'Theo dõi các khoản cần trả và tiền đang chờ người bán xác nhận.' : 'Track amounts to pay and payments awaiting seller confirmation.') : (vi ? 'Theo dõi các khoản cần thu và xác nhận tiền người mua đã khai báo.' : 'Track receivables and confirm payments declared by buyers.')}</p>}</div>
      </header>
    {failed && <p className="payment-attention-error" role="alert">{vi ? 'Chưa cập nhật được hạn thanh toán.' : 'Could not update payment deadlines.'} <button type="button" onClick={() => setAttempt(value => value + 1)}>{vi ? 'Thử lại' : 'Retry'}</button></p>}
    {!rows ? !failed && <p role="status">{vi ? 'Đang tải hạn thanh toán…' : 'Loading payment deadlines…'}</p> : <>
      <div className="payment-attention-filters" role="group" aria-label={vi ? 'Lọc khoản thanh toán' : 'Filter payments'}>{statuses.map(status => <button key={status} type="button" data-status={status} aria-pressed={active === status} onClick={() => setSelected(status)}>
        <span>{labels[status]}</span><strong>{rows.filter(row => row.status === status).length} {vi ? 'khoản' : 'payments'}</strong><small>{totals(status)}</small>
      </button>)}</div>
      <div className="payment-attention-details">
      <h3>{labels[active]} ({filtered.length})</h3>
      {active === 'Pending' && <p className="payment-attention-help">{buyer ? (vi ? 'Khoản đã khai báo được tách riêng; hãy theo dõi xác nhận của người bán.' : 'Declared amounts are listed separately; follow the seller’s confirmation.') : (vi ? 'Mở đơn để kiểm tra chứng từ và xác nhận số tiền thực nhận.' : 'Open the order to review evidence and confirm the amount received.')}</p>}
      {filtered.length === 0 ? <p className="payment-attention-empty">{vi ? 'Không có khoản thanh toán trong nhóm này.' : 'No payments in this group.'}</p> : <ul>{filtered.map(row => <li key={`${row.orderId}:${row.installmentKey}:${row.status}`}>
        <Link to={`/${workspace}/sales/${row.orderId}`}><span><strong>{row.orderNumber}</strong><span>{row.partnerName} · {row.label}</span></span>
          <span className="payment-attention-amount"><strong>{money(row.amount, row.currency)}</strong><span>{row.status === 'Overdue' ? `${vi ? 'Quá hạn' : 'Overdue'} ${row.overdueDays} ${vi ? 'ngày' : 'days'} · ` : ''}{row.dueOn ? `${vi ? 'Hạn' : 'Due'}: ${new Date(`${row.dueOn}T00:00:00`).toLocaleDateString(locale)}` : (vi ? 'Chưa xác định hạn' : 'Due date not set')}</span><small>{active === 'Pending' && !buyer ? (vi ? 'Kiểm tra và xác nhận' : 'Review and confirm') : (vi ? 'Mở đơn hàng' : 'Open order')} →</small></span></Link>
      </li>)}</ul>}
      </div>
    </>}
  </section>
}
