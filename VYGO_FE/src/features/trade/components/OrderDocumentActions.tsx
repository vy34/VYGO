import { Link, useNavigate } from 'react-router'
import { actionLabel } from '../model/salesLabels'
import type { SalesDoc } from '../api/salesTypes'
import { actionTone } from '../model/actionTone'
import { orderTaskLabel, responsibleLabel } from '../model/orderGuidance'
import SalesDocumentActions from './SalesDocumentActions'
import { orderConfirmationDeliveryDate, shipmentResponseDeadlineLabel, shipmentToday } from '../model/shipmentDeadline'

export default function OrderDocumentActions({
  doc,
  actions,
  base,
  vi,
  busy,
  onChoose,
  onCommission,
  onViewOrderChanges,
}: {
  doc: SalesDoc
  actions: string[]
  base: string
  vi: boolean
  busy: boolean
  onChoose: (action: string) => void
  onCommission: () => void
  onViewOrderChanges: () => void
}) {
  const navigate = useNavigate()
  const tasks = doc.guidance?.tasks ?? []
  const cancellation = doc.operations?.shipmentCancellation
  const support = doc.operations?.shipmentCancellationSupport
  const draftShipment = tasks.find((task) => task.code === 'SHIPMENT_DRAFT_CANCELLATION' && task.canAct)
  const next = tasks.find(
    (task) =>
      task.canAct &&
      !['SHIPMENT_CANCELLATION_PENDING', 'SHIPMENT_DRAFT_CANCELLATION'].includes(task.code) &&
      !['ViewProgress', 'ViewCase', 'ProposeShipmentDeadline'].includes(task.action ?? ''),
  )
  const waiting = tasks[0]
  const overdue = doc.operations?.shipmentDeadlineStatus === 'ShipmentOverdue'
  const requestCancellation = doc.isBuyer && overdue && !cancellation
  const confirmationDate = orderConfirmationDeliveryDate(doc)
  const needsDeadline = !confirmationDate || confirmationDate < shipmentToday(doc.paymentSchedule?.terms)
  const primaryLabel =
    next?.action === 'Accept' && needsDeadline
      ? vi
        ? 'Yêu cầu bổ sung hạn bàn giao'
        : 'Request an updated shipment deadline'
      : next?.action && ['ConfirmOrder', 'Accept'].includes(next.action)
        ? actionLabel(next.action, vi, doc.kind)
        : next?.action === 'Create:Delivery'
          ? overdue
            ? vi
              ? 'Ghi nhận giao hàng trễ'
              : 'Record late shipment'
            : vi
              ? 'Giao hàng'
              : 'Ship goods'
          : next?.action === 'Create:Payment'
            ? vi
              ? 'Thanh toán'
              : 'Pay'
            : next?.action === 'Create:Refund'
              ? vi
                ? 'Lập phiếu hoàn tiền'
                : 'Create refund'
              : next?.action === 'Finalize'
                ? vi
                  ? 'Xác nhận hoàn thành giao dịch'
                  : 'Confirm trade completion'
                : next?.action === 'ViewCommission'
                  ? vi
                    ? 'Hoa hồng VYGO'
                    : 'VYGO commission'
                  : next?.code === 'PAYMENT_CONFIRMATION'
                    ? vi
                      ? 'Xác nhận nhận tiền'
                      : 'Confirm funds received'
                    : next?.code === 'AWAITING_RECEIPT'
                      ? vi
                        ? 'Xác nhận nhận hàng'
                        : 'Confirm goods received'
                      : next?.code === 'SHIPMENT_PENDING'
                        ? vi
                          ? 'Tiếp tục giao hàng'
                          : 'Continue shipment'
                        : vi
                          ? 'Tiếp tục xử lý'
                          : 'Continue processing'
  return (
    <>
      {(cancellation || support?.awaitingResponse) && (
        <span className="order-action-status" role="status">
          {support?.awaitingResponse && (
            <>
              {vi ? 'Đã chuyển VYGO hỗ trợ' : 'Awaiting VYGO support'}
              {cancellation?.respondBy && ' · '}
            </>
          )}
          {cancellation?.respondBy ? (
            <>
              {vi ? 'Hạn phản hồi hủy' : 'Cancellation reply due'}{' '}
              <time dateTime={cancellation.respondBy}>{shipmentResponseDeadlineLabel(cancellation.respondBy, vi)}</time>
              {cancellation.responseOverdue && (vi ? ' · Đã quá hạn' : ' · Overdue')}
            </>
          ) : (
            !support?.awaitingResponse &&
            (vi ? 'Chờ bên bán phản hồi yêu cầu hủy' : 'Awaiting seller response to cancellation')
          )}
        </span>
      )}
      {!cancellation && !support?.awaitingResponse && !next && waiting && (
        <span className="order-action-status" role="status">
          {responsibleLabel(waiting.responsibleParty, vi)} · {orderTaskLabel(waiting, doc.currency, vi)}
        </span>
      )}
      {next?.action && (
        <button
          type="button"
          data-tone="primary"
          disabled={busy}
          onClick={() => {
            if (next.action === 'Create:Payment' && next.documentId === doc.id) {
              void navigate(`${base}/${doc.id}?tab=payment`)
            } else if (next.documentId !== doc.id)
              void navigate(
                next.action?.startsWith('Create:')
                  ? `${base}?source=${next.documentId}&kind=${next.action.slice(7)}`
                  : `${base}/${next.documentId}`,
              )
            else if (next.action === 'ViewCommission') onCommission()
            else if (next.action && actions.includes(next.action)) onChoose(next.action)
          }}
        >
          {primaryLabel}
        </button>
      )}
      <SalesDocumentActions
        actions={actions.filter(
          (action) => !cancellation && (action === 'Hold' || (action === 'Close' && !requestCancellation)),
        )}
        kind="Order"
        buyer={doc.isBuyer}
        vi={vi}
        busy={busy}
        onChoose={onChoose}
      />
      {!cancellation && overdue && (doc.orderChanges?.canPropose || doc.orderChanges?.proposal) && (
        <button type="button" disabled={busy} onClick={onViewOrderChanges}>
          {doc.orderChanges.proposal
            ? vi
              ? 'Xem đề xuất đổi hạn bàn giao'
              : 'Review proposed shipment deadline'
            : vi
              ? 'Đổi hạn bàn giao'
              : 'Change shipment deadline'}
        </button>
      )}
      {requestCancellation && actions.includes('Close') && (
        <button type="button" disabled={busy} onClick={() => onChoose('Close')}>
          {vi ? 'Yêu cầu hủy phần chưa giao' : 'Request cancellation of unshipped goods'}
        </button>
      )}
      {draftShipment && (
        <Link to={`${base}/${draftShipment.documentId}`}>{vi ? 'Xử lý phiếu giao nháp' : 'Review draft shipment'}</Link>
      )}
      {cancellation && actions.includes('Close') && !draftShipment && !doc.holds.some((hold) => hold.active) && (
        <button type="button" data-tone="primary" disabled={busy} onClick={() => onChoose('Close')}>
          {vi ? 'Xác nhận hủy phần chưa giao' : 'Confirm cancellation of unshipped goods'}
        </button>
      )}
      {support?.response && (
        <button type="button" disabled={busy} onClick={onViewOrderChanges}>
          {vi ? 'Xem phản hồi của VYGO' : 'View VYGO’s response'}
        </button>
      )}
      {actions
        .filter(
          (action) =>
            !action.startsWith('Create:') && !['Finalize', 'Hold', 'Close', 'Allocate', next?.action].includes(action),
        )
        .map((action) => (
          <button
            type="button"
            key={action}
            data-tone={actionTone(action)}
            disabled={busy}
            onClick={() => onChoose(action)}
          >
            {actionLabel(action, vi, doc.kind)}
          </button>
        ))}
    </>
  )
}
