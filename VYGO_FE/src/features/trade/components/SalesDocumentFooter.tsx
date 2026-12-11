import type { ReactNode } from 'react'
import { isCash } from '../api/salesTypes'
import type { SalesDoc } from '../api/salesTypes'

type Props = {
  doc: SalesDoc | null
  vi: boolean
  editing: boolean
  busy: boolean
  documentDialog: boolean
  quotationDialog: boolean
  /** Totals box rendered at the start of the footer inside document dialogs. */
  summary: ReactNode
  discountedPayable: number | undefined
  money: (value: number) => string
  buyerName: string
  sendConsent: boolean
  onSendConsentChange: (value: boolean) => void
  submitLabel: string
  onCancel: () => void
}

/** Totals, send confirmation and submit/cancel buttons at the bottom of a sales document form. */
export default function SalesDocumentFooter({
  doc,
  vi,
  editing,
  busy,
  documentDialog,
  quotationDialog,
  summary,
  discountedPayable,
  money,
  buyerName,
  sendConsent,
  onSendConsentChange,
  submitLabel,
  onCancel,
}: Props) {
  return (
    <footer
      className={`sales-totals${documentDialog ? ` quotation-totals${editing && quotationDialog ? ' quotation-compact-footer' : ''}` : ''}`}
    >
      {documentDialog && summary}
      {editing
        ? !documentDialog && (
            <p>
              {vi
                ? 'Lưu để tính lại tiền, thuế và kiểm tra nguồn. Giá thay đổi phải được đối tác xác nhận trước khi chốt.'
                : 'Save to recalculate amounts and validate source allocations. Changes require counterparty acceptance.'}
            </p>
          )
        : doc &&
          !documentDialog && (
            <>
              <span>{vi ? 'Tổng thanh toán' : 'Total'}</span>
              <strong>{money(discountedPayable ?? doc.total)}</strong>
              {isCash(doc.kind) && (
                <>
                  <span>{vi ? 'Khoản khai báo' : 'Declared payment'}</span>
                  <strong>{money(doc.paidAmount)}</strong>
                </>
              )}
            </>
          )}
      {editing && quotationDialog && (
        <div className="quotation-send-fields">
          <label className="sales-check">
            <input type="checkbox" checked={sendConsent} onChange={(e) => onSendConsentChange(e.target.checked)} />
            <span>
              {vi ? 'Tôi đã kiểm tra và xác nhận gửi báo giá cho' : 'I reviewed and confirm sending this quotation to'}{' '}
              <strong>{buyerName}</strong>.
            </span>
          </label>
        </div>
      )}
      {editing && (
        <div className="sales-footer-actions">
          <button type="submit" data-tone="primary" disabled={busy || (quotationDialog && !sendConsent)}>
            {busy ? (vi ? 'Đang xử lý…' : 'Processing…') : submitLabel}
          </button>
          <button type="button" onClick={onCancel}>
            {vi ? 'Hủy' : 'Cancel'}
          </button>
        </div>
      )}
    </footer>
  )
}
