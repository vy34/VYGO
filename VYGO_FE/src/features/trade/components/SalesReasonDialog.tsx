import type { FormEvent } from 'react'
import ToastNotice from '../../../shared/components/notifications/ToastNotice'
import type { SalesDoc } from '../api/salesTypes'
import { actionTone } from '../model/actionTone'
import { isReasonRequired, salesActionTitle, shipmentCancellationMode } from '../model/salesActions'
import { shipmentDateLabel } from '../model/shipmentDeadline'
import SalesActionDialog from './SalesActionDialog'

type Props = {
  action: string
  doc: SalesDoc | null
  vi: boolean
  busy: boolean
  error: string
  documentDialog: boolean
  quotationDialog: boolean
  confirmationDeliveryDate: string | null | undefined
  message: string
  onMessageChange: (value: string) => void
  occurredOn: string
  onOccurredOnChange: (value: string) => void
  holdId: string
  onHoldIdChange: (value: string) => void
  consent: boolean
  onConsentChange: (value: boolean) => void
  onSubmit: (event: FormEvent) => void
  onClose: () => void
}

function closeDescription(doc: SalesDoc | null, request: boolean, confirm: boolean, vi: boolean) {
  if (request)
    return vi
      ? 'VYGO tạm dừng giao phần còn lại trong khi chờ bên bán phản hồi. Sau 48 giờ chưa có phản hồi, bạn có thể gửi VYGO hỗ trợ.'
      : 'VYGO pauses the remaining shipment during review. If the seller has not responded after 48 hours, you can ask VYGO for support.'
  if (confirm)
    return vi
      ? 'Chỉ phần chưa giao được đóng. Hàng đã giao vẫn được đối soát, và bên bán lập phiếu hoàn tiền nếu phát sinh tiền thu dư.'
      : 'Only unshipped goods will be closed. Reconcile delivered goods and create a refund if there is any overpayment.'
  if (doc?.kind === 'Quotation')
    return vi
      ? 'Báo giá sẽ được đóng ngay sau khi xác nhận, không cần bên còn lại xác nhận. Lịch sử báo giá vẫn được lưu.'
      : 'The quotation closes immediately upon confirmation without counterparty approval. Its history is preserved.'
  return vi
    ? 'Đóng ngừng cam kết/giao hàng mới; giữ nguyên nghĩa vụ hàng đã giao và công nợ. Đơn hàng/hợp đồng cần bên còn lại xác nhận phần còn lại được đóng.'
    : 'Closing stops new commitments/shipments and preserves existing goods and debt obligations. Orders/contracts require the counterparty to agree to close the remainder.'
}

function reasonPlaceholder(action: string, reasonRequired: boolean, vi: boolean) {
  if (action === 'ProposeChange')
    return vi
      ? 'Ví dụ: điều chỉnh ngày giao hàng, số lượng hoặc điều kiện thanh toán…'
      : 'For example: delivery date, quantity or payment terms…'
  if (action === 'Cancel') return vi ? 'Nhập lý do hủy (không bắt buộc)…' : 'Reason for cancellation (optional)…'
  if (reasonRequired) return vi ? 'Nhập lý do (tối thiểu 3 ký tự)…' : 'Reason (at least 3 characters)…'
  return vi ? 'Ghi chú (không bắt buộc)…' : 'Notes (optional)…'
}

const cancellationResponseActions = [
  'RejectShipmentCancellation',
  'WithdrawShipmentCancellation',
  'EscalateShipmentCancellation',
]

/** Dialog for document actions that take a message/reason and an authorization checkbox. */
export default function SalesReasonDialog({
  action,
  doc,
  vi,
  busy,
  error,
  documentDialog,
  quotationDialog,
  confirmationDeliveryDate,
  message,
  onMessageChange,
  occurredOn,
  onOccurredOnChange,
  holdId,
  onHoldIdChange,
  consent,
  onConsentChange,
  onSubmit,
  onClose,
}: Props) {
  const title = salesActionTitle(action, doc, vi)
  const reasonRequired = isReasonRequired(action)
  const cancellation = shipmentCancellationMode(action, doc)
  const shipmentCancellation = cancellation.cancellation
  return (
    <SalesActionDialog modal={documentDialog} label={`${title} · ${doc?.number ?? ''}`} busy={busy} onClose={onClose}>
      <section className="sales-action-box" aria-label={title}>
        <form onSubmit={onSubmit}>
          {documentDialog && error && <ToastNotice variant="error">{error}</ToastNotice>}
          {!documentDialog && (
            <h3>
              {title} — {doc?.number}
            </h3>
          )}
          {action === 'Cancel' && (
            <p className="sales-action-description">
              {vi
                ? 'Kiểm tra lại thông tin trước khi hủy. Bạn có thể ghi lý do để đối tác tiện theo dõi.'
                : 'Review the details before cancelling. You can add a reason for your counterparty.'}
            </p>
          )}
          {action === 'ProposeChange' && (
            <p className="sales-action-description">
              {vi
                ? 'Nhập lý do để mở bản nháp điều chỉnh. Sau khi cập nhật điều kiện, gửi lại đơn để bên mua chấp thuận.'
                : 'Enter a reason to open an editable draft. Update the terms and send the order back for the buyer to accept.'}
            </p>
          )}
          {action === 'AcknowledgeDelivery' && (
            <>
              <p>
                {vi
                  ? 'Xác nhận đã nhận số lượng hàng trong đợt giao này. Ngày nhận là mốc tính hạn thanh toán theo thỏa thuận; có thể mở khiếu nại nếu có vấn đề chất lượng.'
                  : 'Confirm receipt of the quantities in this shipment. The receipt date starts the agreed payment period; quality issues can be raised as a dispute.'}
              </p>
              <label data-field-size="short">
                <span>{vi ? 'Ngày thực nhận hàng' : 'Actual goods receipt date'}</span>
                <input
                  type="date"
                  value={occurredOn}
                  required
                  onChange={(event) => onOccurredOnChange(event.target.value)}
                />
              </label>
            </>
          )}
          {action === 'Accept' && (
            <p>
              {vi
                ? 'Bạn xác nhận đúng phiên bản, số lượng, giá, thuế, phí, giao hàng và thanh toán đang hiển thị. Đây là xác nhận điều kiện giao dịch của doanh nghiệp bạn.'
                : 'You confirm this revision, quantities, prices, taxes, fees, delivery and payment terms on behalf of your organization.'}
            </p>
          )}
          {doc?.deliveryMode && doc.kind === 'Order' && action === 'Accept' && doc.proposedDeliveryOn && (
            <p>
              {vi ? 'Ngày bàn giao sẽ được xác nhận' : 'Delivery date to confirm'} ·{' '}
              <strong>{shipmentDateLabel(confirmationDeliveryDate!, vi)}</strong>
            </p>
          )}
          {action === 'Close' && <p>{closeDescription(doc, cancellation.request, cancellation.confirm, vi)}</p>}
          {action === 'EscalateShipmentCancellation' && (
            <p>
              {vi
                ? 'VYGO sẽ xem yêu cầu hủy và phản hồi trong lịch sử đơn. Bên bán vẫn có thể phản hồi yêu cầu hủy trong thời gian này.'
                : 'VYGO will review the cancellation request and reply in the order history. The seller can still respond in the meantime.'}
            </p>
          )}
          {shipmentCancellation && (cancellation.confirm || cancellationResponseActions.includes(action)) && (
            <p>
              {vi ? 'Lý do bên mua gửi' : 'Buyer’s reason'} · {shipmentCancellation.reason}
              {' · '}
              <time dateTime={shipmentCancellation.requestedAt}>
                {new Date(shipmentCancellation.requestedAt).toLocaleString(vi ? 'vi-VN' : 'en-GB')}
              </time>
            </p>
          )}
          {action === 'Finalize' && (
            <p>
              {vi
                ? 'Xác nhận hoàn thành giao dịch khi giao nhận, chất lượng và tiền hàng đã đối soát, không còn treo hoặc vụ việc. Hai bên xác nhận trên cùng tập chứng từ.'
                : 'Trade completion requires reconciled goods, inspection and order funds, with no open holds or disputes. Both parties confirm the same evidence.'}
            </p>
          )}
          <label data-field-size="text">
            <span>{vi ? 'Nội dung / Lý do' : 'Message / Reason'}</span>
            <textarea
              required={reasonRequired}
              minLength={reasonRequired ? 3 : undefined}
              rows={3}
              placeholder={reasonPlaceholder(action, reasonRequired, vi)}
              maxLength={3000}
              value={message}
              onChange={(e) => onMessageChange(e.target.value)}
            />
          </label>
          {quotationDialog && action === 'SendQuote' && (
            <p>
              {vi ? 'Báo giá sẽ được gửi trực tiếp cho' : 'This quotation will be sent directly to'}{' '}
              <strong>{doc?.buyerName}</strong>.
            </p>
          )}
          {action === 'Release' && (
            <select
              aria-label={vi ? 'Lý do treo cần xử lý' : 'Hold to release'}
              value={holdId}
              onChange={(e) => onHoldIdChange(e.target.value)}
            >
              {doc?.holds
                .filter((h) => h.active)
                .map((h) => (
                  <option value={h.id} key={h.id}>
                    {h.reason}
                  </option>
                ))}
            </select>
          )}
          <label className="sales-check">
            <input type="checkbox" required checked={consent} onChange={(e) => onConsentChange(e.target.checked)} />
            {vi
              ? 'Tôi đã kiểm tra chứng từ và có quyền thực hiện thao tác này.'
              : 'I reviewed the document and am authorized to perform this action.'}
          </label>
          <footer className="sales-action-footer">
            <button type="button" disabled={busy} onClick={onClose}>
              {vi ? 'Quay lại' : 'Back'}
            </button>
            <button type="submit" data-tone={actionTone(action) ?? 'primary'} disabled={busy || !consent}>
              {busy
                ? vi
                  ? 'Đang xử lý…'
                  : 'Processing…'
                : action === 'ProposeChange'
                  ? vi
                    ? 'Tiếp tục chỉnh sửa'
                    : 'Continue editing'
                  : title}
            </button>
          </footer>
        </form>
      </section>
    </SalesActionDialog>
  )
}
