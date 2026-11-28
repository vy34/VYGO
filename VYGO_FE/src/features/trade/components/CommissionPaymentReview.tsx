import { useState } from 'react'
import type { CommissionPayment } from '../api/commissionPaymentsApi'
import { formatMoney } from '../model/money'
import ConfirmDialog from '../../../shared/components/dialogs/ConfirmDialog'
import '../styles/commission-payments.css'

export default function CommissionPaymentReview({
  payment,
  vi,
  busy,
  onReview,
}: {
  payment: CommissionPayment
  vi: boolean
  busy: boolean
  onReview: (action: 'Confirm' | 'Reject', reference: string, note: string) => void
}) {
  const [reference, setReference] = useState(payment.reference)
  const [note, setNote] = useState('')
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="commission-review-fields">
      <label data-field-size="code">
        <span>{vi ? 'Mã giao dịch VYGO đã nhận' : 'Received bank reference'}</span>
        <input
          disabled={busy}
          maxLength={200}
          value={reference}
          onChange={(event) => setReference(event.target.value)}
        />
      </label>
      <label data-field-size="text">
        <span>{vi ? 'Ghi chú / Lý do từ chối' : 'Note / Rejection reason'}</span>
        <textarea disabled={busy} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className="commission-payment-actions">
        <button type="button" data-tone="primary" disabled={busy || !reference.trim()} onClick={() => setConfirm(true)}>
          {vi ? 'Xác nhận VYGO đã nhận tiền' : 'Confirm VYGO received funds'}
        </button>
        <button
          type="button"
          data-tone="danger"
          disabled={busy || note.trim().length < 3}
          onClick={() => onReview('Reject', '', note)}
        >
          {vi ? 'Từ chối minh chứng' : 'Reject proof'}
        </button>
      </div>
      {confirm && (
        <ConfirmDialog
          title={vi ? 'Xác nhận thu hoa hồng' : 'Confirm commission receipt'}
          message={
            vi
              ? `VYGO đã thực nhận ${formatMoney(payment.amount, payment.currency, vi)} từ ${payment.sellerName}?`
              : `Has VYGO received ${formatMoney(payment.amount, payment.currency, vi)} from ${payment.sellerName}?`
          }
          confirmLabel={vi ? 'Đã nhận tiền' : 'Funds received'}
          cancelLabel={vi ? 'Quay lại' : 'Back'}
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false)
            onReview('Confirm', reference, note)
          }}
        />
      )}
    </div>
  )
}
