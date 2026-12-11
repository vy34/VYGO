import type { FormEvent } from 'react'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import LocalizedDateInput from '../../../shared/components/forms/LocalizedDateInput'
import { isCash } from '../api/salesTypes'
import type { SalesDoc, SalesKind } from '../api/salesTypes'
import { kindLabel } from '../model/salesLabels'
import { shipmentDateLabel } from '../model/shipmentDeadline'
import SalesActionDialog from './SalesActionDialog'

type Props = {
  action: 'PlaceOrder' | 'Confirm'
  doc: SalesDoc | null
  currentKind: SalesKind
  vi: boolean
  busy: boolean
  error: string
  occurredOn: string
  onOccurredOnChange: (value: string) => void
  message: string
  onMessageChange: (value: string) => void
  money: (value: number) => string
  onSubmit: (event: FormEvent) => void
  onClose: () => void
}

function dialogLabel(action: Props['action'], doc: SalesDoc | null, confirmingShipment: boolean, vi: boolean) {
  if (action !== 'Confirm') return vi ? 'Xác nhận gửi đặt hàng' : 'Confirm order submission'
  if (doc?.kind === 'Payment') return vi ? 'Xác nhận nhận tiền' : 'Confirm payment receipt'
  if (confirmingShipment) return vi ? 'Xác nhận bàn giao hàng' : 'Confirm shipment'
  return vi ? 'Xác nhận' : 'Confirm'
}

/** Short confirmation dialog for placing an order, confirming a payment receipt or confirming a shipment. */
export default function SalesConfirmDialog({
  action,
  doc,
  currentKind,
  vi,
  busy,
  error,
  occurredOn,
  onOccurredOnChange,
  message,
  onMessageChange,
  money,
  onSubmit,
  onClose,
}: Props) {
  const confirmingShipment = action === 'Confirm' && doc?.kind === 'Delivery'
  const shipmentDeadline = confirmingShipment ? doc.operations?.deliveryTiming?.shipByOn : null
  return (
    <SalesActionDialog
      modal
      compact
      className={action === 'Confirm' && doc?.kind === 'Payment' ? 'payment-receipt-confirm-dialog' : ''}
      label={dialogLabel(action, doc, confirmingShipment, vi)}
      busy={busy}
      onClose={onClose}
    >
      <section className="sales-action-box">
        <form onSubmit={onSubmit}>
          {error && <ToastNotice variant="error">{error}</ToastNotice>}
          {action === 'Confirm' && doc?.kind === 'Payment' ? (
            <div className="payment-receipt-summary">
              <p>
                {vi
                  ? 'Kiểm tra thông tin khoản tiền đã nhận trước khi xác nhận.'
                  : 'Review the received payment before confirming.'}
              </p>
              <dl>
                <div>
                  <dt>{vi ? 'Số tiền thực nhận' : 'Amount received'}</dt>
                  <dd className="payment-receipt-amount">{money(doc.paidAmount)}</dd>
                </div>
                <div>
                  <dt>{vi ? 'Bên chuyển tiền' : 'Sender'}</dt>
                  <dd>{doc.buyerName}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <p>
              {action === 'Confirm' ? (
                <>
                  {vi ? 'Bạn xác nhận' : 'Confirm'}{' '}
                  {kindLabel(doc?.kind ?? currentKind, vi).toLocaleLowerCase(vi ? 'vi' : 'en')}{' '}
                  <strong>{doc?.number}</strong>?
                </>
              ) : (
                <>
                  {vi ? 'Bạn xác nhận gửi đơn hàng' : 'Confirm sending order'} <strong>{doc?.number}</strong>{' '}
                  {vi ? 'cho' : 'to'} <strong>{doc?.sellerName}</strong>?
                </>
              )}
            </p>
          )}
          {action === 'Confirm' && doc && isCash(doc.kind) && (
            <label data-field-size="short" htmlFor="confirm-payment-receipt-date">
              <span>{vi ? 'Ngày thực nhận' : 'Actual receipt date'}</span>
              <LocalizedDateInput
                id="confirm-payment-receipt-date"
                value={occurredOn}
                required
                dayFirst
                onChange={onOccurredOnChange}
              />
            </label>
          )}
          {confirmingShipment && (
            <>
              <p>
                {vi ? 'Nhập ngày hàng thực tế được bàn giao.' : 'Enter the date the goods were actually dispatched.'}
                {shipmentDeadline && (
                  <>
                    {' '}
                    {vi ? 'Hạn bàn giao hiện tại' : 'Current shipment deadline'} ·{' '}
                    {shipmentDateLabel(shipmentDeadline, vi)}.
                  </>
                )}
              </p>
              <label data-field-size="short" htmlFor="confirm-actual-shipment-date">
                <span>{vi ? 'Ngày bàn giao thực tế' : 'Actual shipment date'}</span>
                <LocalizedDateInput
                  id="confirm-actual-shipment-date"
                  value={occurredOn}
                  max={doc.goodsReceiptToday ?? undefined}
                  required
                  dayFirst
                  onChange={onOccurredOnChange}
                />
              </label>
              <label data-field-size="text">
                <span>{vi ? 'Ghi chú bàn giao (không bắt buộc)' : 'Shipment note (optional)'}</span>
                <textarea rows={3} maxLength={3000} value={message} onChange={(e) => onMessageChange(e.target.value)} />
              </label>
            </>
          )}
          <footer className="sales-action-footer">
            <button type="button" disabled={busy} onClick={onClose}>
              {vi ? 'Hủy' : 'Cancel'}
            </button>
            <button
              type="submit"
              data-tone="primary"
              disabled={
                busy || (action === 'Confirm' && !!doc && (confirmingShipment || isCash(doc.kind)) && !occurredOn)
              }
            >
              {busy ? (vi ? 'Đang gửi…' : 'Sending…') : vi ? 'Xác nhận' : 'Confirm'}
            </button>
          </footer>
        </form>
      </section>
    </SalesActionDialog>
  )
}
