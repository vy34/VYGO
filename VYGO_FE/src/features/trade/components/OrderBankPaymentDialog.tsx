import { useCallback, useEffect, useState } from 'react'
import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import type { SalesDoc } from '../api/salesTypes'
import { salesApi } from '../api/salesApi'
import BankPaymentModal from '../../banking/components/BankPaymentModal'
import OrderBankPaymentPanel from './OrderBankPaymentPanel'

/** Pays one installment of an order by bank transfer. */
export default function OrderBankPaymentDialog({
  doc,
  installmentKey,
  recordUrl,
  vi,
  onClose,
  onPaid,
}: {
  doc: SalesDoc
  installmentKey: string
  recordUrl: string | undefined
  vi: boolean
  onClose: () => void
  onPaid: (updated: SalesDoc) => void
}) {
  const [status, setStatus] = useState<'waiting' | 'confirming' | 'success'>('waiting')
  const confirmPayment = useCallback(() => setStatus('confirming'), [])

  useEffect(() => {
    if (status !== 'confirming') return
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)])
    const startedAt = performance.now()
    let timer: number | undefined
    const refreshOrder = async () => {
      try {
        const updated = await salesApi.get(doc.id, signal)
        if (!controller.signal.aborted) onPaid(updated)
      } catch {
        // The payment is already confirmed. The order page retries its own refresh.
      }
      if (controller.signal.aborted) return
      window.dispatchEvent(new Event('vygo:bank-payment'))
      timer = window.setTimeout(() => setStatus('success'), Math.max(0, 750 - (performance.now() - startedAt)))
    }
    void refreshOrder()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [doc.id, onPaid, status])

  useEffect(() => {
    if (status !== 'success') return
    const timer = window.setTimeout(onClose, 2000)
    return () => window.clearTimeout(timer)
  }, [status, onClose])

  if (status === 'waiting')
    return (
      <BankPaymentModal
        key="qr"
        title={vi ? 'Thanh toán chuyển khoản' : 'Bank transfer payment'}
        className="order-bank-payment-dialog"
        showHeading={false}
        vi={vi}
        onClose={onClose}
      >
        <OrderBankPaymentPanel
          doc={doc}
          installmentKey={installmentKey}
          recordUrl={recordUrl}
          vi={vi}
          onPaid={confirmPayment}
        />
      </BankPaymentModal>
    )

  return (
    <BankPaymentModal
      key="feedback"
      title={vi ? 'Trạng thái thanh toán' : 'Payment status'}
      className="order-bank-payment-result-dialog"
      showHeading={false}
      vi={vi}
      onClose={onClose}
    >
      <div className="order-bank-payment-feedback" role="status">
        {status === 'confirming' ? (
          <>
            <span className="order-bank-payment-spinner" aria-hidden="true" />
            <p>{vi ? 'Đang cập nhật giao dịch…' : 'Updating payment…'}</p>
          </>
        ) : (
          <>
            <span className="order-bank-payment-check" aria-hidden="true">
              <OverviewIcon name="check" size={26} />
            </span>
            <p>{vi ? 'Giao dịch thành công' : 'Payment successful'}</p>
          </>
        )}
      </div>
    </BankPaymentModal>
  )
}
