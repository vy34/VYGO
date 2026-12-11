import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { getRealtimeAccessToken } from '../../../shared/api/client'
import BankTransferDetails from '../../banking/components/BankTransferDetails'
import { bankingApi, bankingError } from '../../banking/api/bankingApi'
import type { BankPayment, PaymentContext } from '../../banking/api/bankingApi'
import type { SalesDoc } from '../api/salesTypes'
import { salesApi } from '../api/salesApi'
import '../../banking/styles/banking.css'

export default function OrderBankPaymentPanel({
  doc,
  installmentKey,
  recordUrl,
  vi,
  onPaid,
}: {
  doc: SalesDoc
  installmentKey: string
  recordUrl: string | undefined
  vi: boolean
  onPaid: () => void
}) {
  const [context, setContext] = useState<PaymentContext | null>(null)
  const [payment, setPayment] = useState<BankPayment | null>(null)
  const displayedPayment = useRef<BankPayment | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const next = doc.paymentSchedule?.installments.find((row) => row.key === installmentKey)
  const settled = !!next && next.outstanding <= 0
  const installment = next?.key ?? ''
  const canPay =
    !!doc.paymentSchedule?.active &&
    !!next?.dueOn &&
    next.outstanding > next.pending &&
    doc.currency === 'VND' &&
    ['Accepted', 'Closed'].includes(doc.state) &&
    !doc.completedAt &&
    !doc.holds.some((h) => h.active) &&
    !doc.paymentSchedule?.proposal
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
        const requests = result.requests.filter((p) => p.installmentKey === installmentKey)
        const displayed = displayedPayment.current
        // A QR can ask for less than the original request if the outstanding balance has changed.
        const confirmed =
          displayed &&
          requests.find(
            (p) =>
              p.id === displayed.id &&
              (p.status === 'Paid' || p.paidAmount - displayed.paidAmount >= displayed.remainingAmount),
          )
        if (confirmed) {
          onPaid()
          return
        }
        if (!result.enabled || !result.hasActiveAccount || !canPay || !installment) {
          setPayment(null)
          setError('')
          return
        }
        let current = requests.find((p) => p.qrImageUrl)
        // Bank confirmation can arrive before the order refresh. Check the latest balance
        // before issuing another request for an installment whose previous request is paid.
        if (!current && requests.some((p) => p.status === 'Paid')) {
          const updated = await salesApi.get(doc.id, c.signal)
          if (c.signal.aborted) return
          const row = updated.paymentSchedule?.installments.find((row) => row.key === installment)
          window.dispatchEvent(new Event('vygo:bank-payment'))
          if (!row || row.outstanding <= row.pending) {
            setPayment(null)
            setError('')
            return
          }
        }
        // Issue only for the installment selected by the user in the payment popup.
        if (current && !current.transferMemo) current = await bankingApi.createPayment(doc.id, installment, c.signal)
        current ??= await bankingApi.createPayment(doc.id, installment, c.signal)
        if (!c.signal.aborted) {
          if (current.qrImageUrl) displayedPayment.current = current
          setPayment(current)
          setError('')
        }
      } catch (e) {
        if (!c.signal.aborted) {
          setPayment(null)
          setError(bankingError(e, vi))
        }
      } finally {
        loading = false
      }
    }
    void load()
    const timer = window.setInterval(() => {
      void load()
    }, 5000)
    const refresh = () => {
      void load()
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('vygo:bank-payment', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      c.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('vygo:bank-payment', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [doc.id, doc.currency, doc.money?.netReceived, installment, installmentKey, canPay, attempt, vi, onPaid])
  useEffect(() => {
    if (!context?.enabled) return
    let disposed = false
    const base = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
    const hub = new HubConnectionBuilder()
      .withUrl(`${base}/api/v1/banking/hub`, { accessTokenFactory: getRealtimeAccessToken })
      .withAutomaticReconnect()
      .configureLogging(LogLevel.None)
      .build()
    const refresh = () => {
      window.dispatchEvent(new Event('vygo:bank-payment'))
    }
    hub.on('PaymentStatusChanged', (event: { orderId: string }) => {
      if (event.orderId === doc.id) refresh()
    })
    hub.onreconnected(refresh)
    void hub
      .start()
      .then(() => {
        if (disposed) return hub.stop()
        refresh()
      })
      .catch(() => {
        /* REST polling handles initial connection failures. */
      })
    const heartbeat = window.setInterval(() => {
      void hub.invoke('Heartbeat').catch(() => {})
    }, 30000)
    return () => {
      disposed = true
      window.clearInterval(heartbeat)
      void hub.stop()
    }
  }, [doc.id, context?.enabled])
  if (settled)
    return (
      <section className="bank-payment-panel">
        <p className="bank-payment-success" role="status">
          {next.label} · {vi ? 'Đã thanh toán' : 'Paid'}
        </p>
      </section>
    )
  return (
    <section className="bank-payment-panel" aria-label={vi ? 'Chuyển khoản tự động' : 'Automatic bank transfer'}>
      {context && !context.enabled && (
        <p role="status">{vi ? 'Thanh toán tự động chưa được bật.' : 'Automatic payments are not enabled yet.'}</p>
      )}
      {error && (
        <p role="alert">
          {error}{' '}
          <button type="button" onClick={() => setAttempt((a) => a + 1)}>
            {vi ? 'Thử lại' : 'Retry'}
          </button>
        </p>
      )}
      {!context && !error && (
        <p role="status">{vi ? 'Đang kiểm tra tài khoản nhận…' : 'Checking receiving account…'}</p>
      )}
      {context?.enabled && context.hasActiveAccount && canPay && !payment && !error && (
        <p role="status">{vi ? 'Đang tải mã QR…' : 'Loading payment QR…'}</p>
      )}
      {context?.enabled && doc.currency !== 'VND' && (
        <p>
          {vi
            ? 'Đối soát tự động hiện hỗ trợ chuyển khoản VND. Khoản ngoại tệ tiếp tục dùng xác nhận thủ công.'
            : 'Automatic reconciliation supports VND transfers. Foreign currency payments use manual confirmation.'}
        </p>
      )}
      {context?.enabled && !context.hasActiveAccount && (
        <p>
          {vi
            ? 'Chưa có tài khoản nhận sẵn sàng để đối soát tự động. Người bán cần kiểm tra liên kết ngân hàng.'
            : 'No receiving account is ready for automatic reconciliation. The seller needs to check their bank connection.'}{' '}
          {!doc.isBuyer && (
            <Link to="/seller/account#banking">{vi ? 'Kiểm tra tài khoản' : 'Check bank accounts'}</Link>
          )}
        </p>
      )}
      {context?.enabled && context.hasActiveAccount && !canPay && (
        <p role="status">
          {vi
            ? 'Đợt thanh toán này chưa sẵn sàng hoặc đang chờ xác nhận. Vui lòng kiểm tra lịch thanh toán.'
            : 'This installment is unavailable or awaiting confirmation. Please check the payment schedule.'}
        </p>
      )}
      {payment && canPay && <BankTransferDetails key={payment.id} payment={payment} vi={vi} />}
      {recordUrl && (error || (context && (!context.enabled || !context.hasActiveAccount))) && (
        <div>
          {doc.isBuyer && (
            <p>
              {vi
                ? 'Trao đổi với người bán để xác nhận thông tin chuyển khoản. Nếu đã chuyển tiền, hãy gửi minh chứng để người bán xác nhận.'
                : 'Confirm the transfer details with the seller. If you have already paid, submit proof for the seller to confirm.'}
            </p>
          )}
          <Link className="payment-installment-action" to={recordUrl}>
            {doc.isBuyer
              ? vi
                ? 'Gửi minh chứng chuyển khoản'
                : 'Submit transfer proof'
              : vi
                ? 'Ghi nhận thanh toán'
                : 'Record payment'}
          </Link>
        </div>
      )}
      {context?.enabled && !doc.isBuyer && context.hasActiveAccount && !payment && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setBusy(true)
            void bankingApi
              .sync()
              .then(() => setAttempt((a) => a + 1))
              .catch((e) => setError(bankingError(e, vi)))
              .finally(() => setBusy(false))
          }}
        >
          {vi ? 'Kiểm tra kết nối ngân hàng' : 'Check bank connection'}
        </button>
      )}
    </section>
  )
}
