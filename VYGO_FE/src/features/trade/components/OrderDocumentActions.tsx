import { useNavigate } from 'react-router'
import { actionLabel } from '../model/salesLabels'
import type { SalesDoc } from '../api/salesApi'
import { actionTone } from '../model/actionTone'
import { orderTaskLabel, responsibleLabel } from '../model/orderGuidance'
import SalesDocumentActions from './SalesDocumentActions'
import { orderConfirmationDeliveryDate, shipmentToday } from '../model/shipmentDeadline'

export default function OrderDocumentActions({
  doc,
  actions,
  base,
  vi,
  busy,
  onChoose,
  onCommission,
}: {
  doc: SalesDoc
  actions: string[]
  base: string
  vi: boolean
  busy: boolean
  onChoose: (action: string) => void
  onCommission: () => void
}) {
  const navigate = useNavigate()
  const tasks = doc.guidance?.tasks ?? []
  const next = tasks.find(
    (task) => task.canAct && !['ViewProgress', 'ViewCase', 'ProposeShipmentDeadline'].includes(task.action ?? ''),
  )
  const waiting = tasks[0]
  const overdueClose = doc.isBuyer && doc.operations?.shipmentDeadlineStatus === 'ShipmentOverdue'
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
          ? vi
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
      {!next && waiting && (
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
        actions={actions.filter((action) => action === 'Hold' || (action === 'Close' && !overdueClose))}
        kind="Order"
        buyer={doc.isBuyer}
        vi={vi}
        busy={busy}
        onChoose={onChoose}
      />
      {overdueClose && actions.includes('Close') && (
        <button type="button" disabled={busy} onClick={() => onChoose('Close')}>
          {vi ? 'Yêu cầu hủy phần chưa giao' : 'Request cancellation of unshipped goods'}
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
