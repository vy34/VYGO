import type { SalesDoc, SalesKind } from '../api/salesTypes'
import { actionLabel } from './salesLabels'

/** Actions handled elsewhere (dedicated panels or internal flows) and never shown as toolbar buttons. */
const hiddenToolbarActions = [
  'Create:Invoice',
  'Create:Credit',
  'Allocate',
  'Approve',
  'Return',
  'Unapprove',
  'Message',
  'ProposeShipmentDeadline',
]
const hiddenQuotationActions = ['Submit', 'Approve', 'Return', 'Unapprove', 'Publish']

/** Actions that require the user to enter a reason (min. 3 characters). */
const reasonRequiredActions = [
  'Close',
  'RejectShipmentCancellation',
  'Reopen',
  'Hold',
  'Release',
  'Decline',
  'RequestChange',
  'ProposeChange',
  'ReturnPayment',
]

export const isReasonRequired = (action: string) => reasonRequiredActions.includes(action)

/** A delivery cannot be confirmed while a required advance is still outstanding, unless overridden. */
export const isDeliveryPaymentBlocked = (doc: SalesDoc | null) =>
  doc?.kind === 'Delivery' &&
  (doc.paymentSchedule?.beforeDeliveryOutstanding ?? 0) > 0 &&
  !doc.paymentSchedule?.deliveryPaymentOverridden

export function visibleDocumentActions(doc: SalesDoc | null, kind: SalesKind, quotationDialog: boolean) {
  const paymentBlocked = isDeliveryPaymentBlocked(doc)
  return (
    doc?.allowedActions.filter(
      (a) =>
        !(a === 'Confirm' && paymentBlocked) &&
        doc.state !== 'Cancelled' &&
        !hiddenToolbarActions.includes(a) &&
        !(kind === 'Payment' && a === 'Allocate') &&
        (!quotationDialog || !hiddenQuotationActions.includes(a)),
    ) ?? []
  )
}

/** Message pre-filled when an action dialog opens. */
export function defaultActionMessage(name: string, doc: SalesDoc, vi: boolean, quotationMessage: string) {
  if (name === 'SendQuote') return quotationMessage
  if (name !== 'Close' || doc.kind !== 'Order') return ''
  if (doc.operations?.shipmentCancellation)
    return vi ? 'Đồng ý hủy phần hàng chưa bàn giao.' : 'Agreed to cancel the unshipped goods.'
  if (doc.isBuyer && doc.operations?.shipmentDeadlineStatus === 'ShipmentOverdue')
    return vi
      ? 'Yêu cầu hủy phần hàng chưa bàn giao do quá hạn.'
      : 'Cancel the unshipped goods after the shipment deadline.'
  return ''
}

/** How a Close action on an order relates to the shipment-cancellation workflow. */
export function shipmentCancellationMode(action: string, doc: SalesDoc | null) {
  const cancellation = doc?.kind === 'Order' ? doc.operations?.shipmentCancellation : null
  const request =
    action === 'Close' &&
    !!doc?.isBuyer &&
    doc.operations?.shipmentDeadlineStatus === 'ShipmentOverdue' &&
    !cancellation
  const confirm = action === 'Close' && !!cancellation
  return { cancellation, request, confirm }
}

export function salesActionTitle(action: string, doc: SalesDoc | null, vi: boolean) {
  const mode = shipmentCancellationMode(action, doc)
  if (mode.request) return vi ? 'Yêu cầu hủy phần chưa giao' : 'Request cancellation of unshipped goods'
  if (mode.confirm) return vi ? 'Xác nhận hủy phần chưa giao' : 'Confirm cancellation of unshipped goods'
  return actionLabel(action, vi, doc?.kind)
}
