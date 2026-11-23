import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { getRealtimeAccessToken } from '../../../shared/api/client'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { bankingApi, bankingError } from '../api/bankingApi'
import type { BankPayment, PaymentContext } from '../api/bankingApi'
import type { SalesDoc } from '../../trade/api/salesApi'
import { salesApi } from '../../trade/api/salesApi'
import '../styles/banking.css'

export default function BankPaymentPanel({ doc, installmentKey, vi }: { doc: SalesDoc; installmentKey: string; vi: boolean }) {
  const [context, setContext] = useState<PaymentContext | null>(null)
  const [payment, setPayment] = useState<BankPayment | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [failedQrUrl, setFailedQrUrl] = useState<string | null>(null)
  const [copiedValue, setCopiedValue] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const next = doc.paymentSchedule?.installments.find(row => row.key === installmentKey)
  const settled = !!next && next.outstanding <= 0
  const installment = next?.key ?? ''
  const canPay = !!doc.paymentSchedule?.active && !!next?.dueOn && next.outstanding > next.pending
    && doc.currency === 'VND' && ['Accepted', 'Closed'].includes(doc.state) && !doc.completedAt && !doc.holds.some(h => h.active) && !doc.paymentSchedule?.proposal
  useEffect(() => {
    const c = new AbortController()
    let loading = false
    const load = async () => {
      if (loading || document.hidden) return
      loading = true
      try {
        const result = await bankingApi.payments(doc.id, c.signal)
        if (c.signal.aborted) return
        setContext(result)
        if (!result.enabled || !result.hasActiveAccount || !canPay || !installment) { setPayment(null); setError(''); return }
        let current = result.requests.find(p => p.installmentKey === installment && p.qrImageUrl)
        // Bank confirmation can arrive before the order refresh. Check the latest balance
        // before issuing another request for an installment whose previous request is paid.
        if (!current && result.requests.some(p => p.installmentKey === installment && p.status === 'Paid')) {
          const updated = await salesApi.get(doc.id, c.signal)
          if (c.signal.aborted) return
          const row = updated.paymentSchedule?.installments.find(row => row.key === installment)
          window.dispatchEvent(new Event('vygo:bank-payment'))
          if (!row || row.outstanding <= row.pending) { setPayment(null); setError(''); return }
        }
        // Issue only for the installment selected by the user in the payment popup.
        if (current && !current.transferMemo) current = await bankingApi.createPayment(doc.id, installment, c.signal)
        current ??= await bankingApi.createPayment(doc.id, installment, c.signal)
        if (!c.signal.aborted) { setPayment(current); setError('') }
      } catch (e) { if (!c.signal.aborted) { setPayment(null); setError(bankingError(e, vi)) } }
      finally { loading = false }
    }
    void load()
    const timer = window.setInterval(() => { void load() }, 5000)
    const refresh = () => { void load() }
    window.addEventListener('focus', refresh)
    window.addEventListener('vygo:bank-payment', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => { c.abort(); window.clearInterval(timer); window.removeEventListener('focus', refresh); window.removeEventListener('vygo:bank-payment', refresh); document.removeEventListener('visibilitychange', refresh) }
  }, [doc.id, doc.currency, doc.money?.netReceived, installment, canPay, attempt, vi])
  useEffect(() => {
    if (!context?.enabled) return
    let disposed = false
    const base = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
    const hub = new HubConnectionBuilder().withUrl(`${base}/api/v1/banking/hub`, { accessTokenFactory: getRealtimeAccessToken }).withAutomaticReconnect().configureLogging(LogLevel.None).build()
    const refresh = () => { window.dispatchEvent(new Event('vygo:bank-payment')) }
    hub.on('PaymentStatusChanged', (event: { orderId: string }) => { if (event.orderId === doc.id) refresh() })
    hub.onreconnected(refresh)
    void hub.start().then(() => { if (disposed) return hub.stop(); refresh() }).catch(() => { /* REST polling handles initial connection failures. */ })
    const heartbeat = window.setInterval(() => { void hub.invoke('Heartbeat').catch(() => {}) }, 30000)
    return () => { disposed = true; window.clearInterval(heartbeat); void hub.stop() }
  }, [doc.id, context?.enabled])
  if (settled) return <section className="bank-payment-panel"><p className="bank-payment-success" role="status">{next.label} · {vi ? 'Đã thanh toán' : 'Paid'}</p></section>
  const qrImageUrl = payment?.qrImageUrl?.replace(/-qr_only\.svg(?=\?|$)/, '-print.svg') ?? null
  const qrFailed = !!qrImageUrl && failedQrUrl === qrImageUrl
  const money = (value: number) => new Intl.NumberFormat(vi ? 'vi-VN' : 'en-GB', { style: 'currency', currency: 'VND' }).format(value)
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); setCopiedValue(value) } catch { setCopiedValue(null) }
  }
  const copyButton = (value: string, label: string) => <button type="button" className="bank-payment-copy" aria-label={copiedValue === value ? (vi ? 'Đã sao chép' : 'Copied') : label} title={copiedValue === value ? (vi ? 'Đã sao chép' : 'Copied') : label} onClick={() => { void copy(value) }}><OverviewIcon name={copiedValue === value ? 'check' : 'copy'} size={17} /></button>
  return <section className="bank-payment-panel" aria-label={vi ? 'Chuyển khoản tự động' : 'Automatic bank transfer'}>
    {context && !context.enabled && <p role="status">{vi ? 'Thanh toán tự động chưa được bật.' : 'Automatic payments are not enabled yet.'}</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => setAttempt(a => a + 1)}>{vi ? 'Thử lại' : 'Retry'}</button></p>}
    {!context && !error && <p role="status">{vi ? 'Đang kiểm tra tài khoản nhận…' : 'Checking receiving account…'}</p>}
    {context?.enabled && context.hasActiveAccount && canPay && !payment && !error && <p role="status">{vi ? 'Đang tải mã QR…' : 'Loading payment QR…'}</p>}
    {context?.enabled && doc.currency !== 'VND' && <p>{vi ? 'Đối soát tự động hiện hỗ trợ chuyển khoản VND. Khoản ngoại tệ tiếp tục dùng xác nhận thủ công.' : 'Automatic reconciliation supports VND transfers. Foreign currency payments use manual confirmation.'}</p>}
    {context?.enabled && !context.hasActiveAccount && <p>{vi ? 'Chưa có tài khoản nhận sẵn sàng để đối soát tự động. Người bán cần kiểm tra liên kết ngân hàng.' : 'No receiving account is ready for automatic reconciliation. The seller needs to check their bank connection.'} {!doc.isBuyer && <Link to="/seller/account#banking">{vi ? 'Kiểm tra tài khoản' : 'Check bank accounts'}</Link>}</p>}
    {context?.enabled && context.hasActiveAccount && !canPay && <p role="status">{vi ? 'Đợt thanh toán này chưa sẵn sàng hoặc đang chờ xác nhận. Vui lòng kiểm tra lịch thanh toán.' : 'This installment is unavailable or awaiting confirmation. Please check the payment schedule.'}</p>}
    {payment && canPay && <>
      <div className="bank-payment-details">
        {qrImageUrl && !qrFailed && <img key={qrImageUrl} src={qrImageUrl} width={600} height={776} referrerPolicy="no-referrer" alt={`${vi ? 'QR chuyển khoản' : 'Bank transfer QR'} · ${money(payment.remainingAmount)} · ${payment.bankName} · ${payment.accountNumber} · ${payment.accountHolder} · ${payment.transferMemo || payment.paymentCode}`} onError={() => setFailedQrUrl(qrImageUrl)} />}
        {(qrFailed || !qrImageUrl) && <dl><div><dt>{vi ? 'Số tiền' : 'Amount'}</dt><dd><strong>{money(payment.remainingAmount)}</strong></dd></div><div><dt>{vi ? 'Ngân hàng' : 'Bank'}</dt><dd>{payment.bankName}</dd></div><div><dt>{vi ? 'Số tài khoản' : 'Account number'}</dt><dd><strong>{payment.accountNumber}</strong>{copyButton(payment.accountNumber, vi ? 'Sao chép số tài khoản' : 'Copy account number')}</dd></div><div><dt>{vi ? 'Người nhận' : 'Recipient'}</dt><dd>{payment.accountHolder}</dd></div><div><dt>{vi ? 'Nội dung' : 'Memo'}</dt><dd><strong className="bank-payment-code">{payment.transferMemo || payment.paymentCode}</strong>{copyButton(payment.transferMemo || payment.paymentCode, vi ? 'Sao chép nội dung chuyển khoản' : 'Copy transfer memo')}</dd></div></dl>}
      </div>
      {qrFailed && <p role="status">{vi ? 'Không tải được mã QR. Chuyển khoản theo thông tin ở trên.' : 'QR code unavailable. Use the transfer details above.'}</p>}
      {payment.paidAmount > 0 && <p className="bank-payment-received">{vi ? 'Đã nhận' : 'Received'}: <strong>{money(payment.paidAmount)}</strong></p>}
      <p className="bank-payment-status" role="status">{vi ? 'Tự động cập nhật khi nhận được tiền.' : 'Updates automatically when payment is received.'}</p>
    </>}
    {context?.enabled && !doc.isBuyer && context.hasActiveAccount && !payment && <button type="button" disabled={busy} onClick={() => { setBusy(true); void bankingApi.sync().then(() => setAttempt(a => a + 1)).catch(e => setError(bankingError(e, vi))).finally(() => setBusy(false)) }}>{vi ? 'Kiểm tra kết nối ngân hàng' : 'Check bank connection'}</button>}
  </section>
}
