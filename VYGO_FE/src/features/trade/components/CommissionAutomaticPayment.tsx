import { useEffect, useState } from 'react'
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { getRealtimeAccessToken } from '../../../shared/api/client'
import { bankingApi, bankingError } from '../../banking/api/bankingApi'
import type { BankPayment, PaymentContext } from '../../banking/api/bankingApi'
import { BankPaymentModal } from '../../banking/components/BankPaymentDialog'
import BankTransferDetails from '../../banking/components/BankTransferDetails'
import '../../banking/styles/banking.css'

export default function CommissionAutomaticPayment({
  orderId,
  vi,
  onClose,
  onSaved,
  onManual,
}: {
  orderId: string
  vi: boolean
  onClose: () => void
  onSaved: () => void
  onManual: () => void
}) {
  const [context, setContext] = useState<PaymentContext | null>(null)
  const [payment, setPayment] = useState<BankPayment | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let loading = false
    const load = async () => {
      if (loading || document.hidden) return
      loading = true
      try {
        const result = await bankingApi.commissionPayments(orderId, controller.signal)
        if (controller.signal.aborted) return
        setContext(result)
        if (!result.enabled || !result.hasActiveAccount || result.outstanding === 0) {
          setPayment(null)
          setError('')
          return
        }
        const current =
          result.requests.find((row) => row.qrImageUrl) ??
          (await bankingApi.createCommissionPayment(orderId, controller.signal))
        if (!controller.signal.aborted) {
          setPayment(current)
          setError('')
        }
      } catch (reason) {
        if (!controller.signal.aborted) {
          setPayment(null)
          setError(bankingError(reason, vi))
        }
      } finally {
        loading = false
      }
    }
    void load()
    const refresh = () => {
      void load()
    }
    const timer = window.setInterval(refresh, 5000)
    window.addEventListener('focus', refresh)
    window.addEventListener('vygo:bank-payment', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('vygo:bank-payment', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [orderId, vi, retry])
  useEffect(() => {
    if (!context?.enabled) return
    let disposed = false
    const base = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')
    const hub = new HubConnectionBuilder()
      .withUrl(`${base}/api/v1/banking/hub`, { accessTokenFactory: getRealtimeAccessToken })
      .withAutomaticReconnect()
      .configureLogging(LogLevel.None)
      .build()
    const refresh = () => window.dispatchEvent(new Event('vygo:bank-payment'))
    hub.on('PaymentStatusChanged', (event: { orderId: string }) => {
      if (event.orderId === orderId) refresh()
    })
    hub.onreconnected(refresh)
    void hub
      .start()
      .then(() => {
        if (disposed) return hub.stop()
        refresh()
      })
      .catch(() => {})
    const heartbeat = window.setInterval(() => {
      void hub.invoke('Heartbeat').catch(() => {})
    }, 30000)
    return () => {
      disposed = true
      window.clearInterval(heartbeat)
      void hub.stop()
    }
  }, [orderId, context?.enabled])
  const settled = context?.outstanding === 0
  return (
    <BankPaymentModal
      className="commission-bank-payment-dialog"
      title={vi ? 'Thanh toán hoa hồng VYGO' : 'Pay VYGO commission'}
      vi={vi}
      onClose={() => {
        onSaved()
        onClose()
      }}
    >
      <section className="bank-payment-panel">
        {error && (
          <p role="alert">
            {error}{' '}
            <button type="button" onClick={() => setRetry((value) => value + 1)}>
              {vi ? 'Thử lại' : 'Retry'}
            </button>
          </p>
        )}
        {!context && !error && (
          <p role="status">
            {vi ? 'Đang kiểm tra tài khoản nhận hoa hồng…' : 'Checking commission receiving account…'}
          </p>
        )}
        {settled && (
          <p className="bank-payment-success" role="status">
            {vi ? 'Đã thanh toán đủ hoa hồng VYGO.' : 'VYGO commission is fully paid.'}
          </p>
        )}
        {context && !settled && !context.enabled && (
          <p role="status">
            {vi
              ? 'Thanh toán tự động chưa được bật. Bạn có thể gửi minh chứng chuyển khoản để VYGO xác nhận.'
              : 'Automatic payments are not enabled. You can submit transfer evidence for VYGO to confirm.'}
          </p>
        )}
        {context?.enabled && !settled && !context.hasActiveAccount && (
          <p role="status">
            {vi
              ? 'Tài khoản nhận hoa hồng chưa sẵn sàng. VYGO cần kiểm tra liên kết ngân hàng và áp dụng tài khoản mặc định trong phần Tài khoản nhận phí.'
              : 'The commission receiving account is not ready. VYGO needs to check its bank connection and apply the default account in Receiving account settings.'}
          </p>
        )}
        {context?.enabled && context.hasActiveAccount && !settled && !payment && !error && (
          <p role="status">{vi ? 'Đang tải mã QR…' : 'Loading payment QR…'}</p>
        )}
        {payment && !settled && <BankTransferDetails key={payment.id} payment={payment} vi={vi} />}
        {context && !settled && (!context.enabled || !context.hasActiveAccount || error) && (
          <footer className="commission-bank-payment-actions">
            <button type="button" onClick={onManual}>
              {vi ? 'Gửi minh chứng chuyển khoản' : 'Submit transfer evidence'}
            </button>
          </footer>
        )}
      </section>
    </BankPaymentModal>
  )
}
